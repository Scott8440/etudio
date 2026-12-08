// Raw MIDI bytes -> normalized input events.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InputEvent } from "../src/input/events";
import { createMidiSource, parseMidiMessage, type MidiStatus } from "../src/input/midi";

const parse = (...bytes: number[]) => parseMidiMessage(bytes, 12.5, "in1");

describe("parseMidiMessage", () => {
  it("parses note-on with channel, velocity and the event's timestamp", () => {
    expect(parse(0x93, 60, 90)).toEqual({
      type: "noteOn",
      note: 60,
      velocity: 90,
      time: 12.5,
      source: "in1",
      channel: 3,
    });
  });

  it("treats note-off and note-on with velocity 0 as note-off", () => {
    expect(parse(0x80, 60, 40)).toMatchObject({ type: "noteOff", note: 60, channel: 0 });
    expect(parse(0x91, 60, 0)).toMatchObject({ type: "noteOff", note: 60, channel: 1 });
  });

  it("reads the sustain pedal with a threshold of 64", () => {
    expect(parse(0xb0, 64, 127)).toMatchObject({ type: "pedal", down: true });
    expect(parse(0xb0, 64, 64)).toMatchObject({ type: "pedal", down: true });
    expect(parse(0xb0, 64, 63)).toMatchObject({ type: "pedal", down: false });
  });

  it("turns CC 120 and 123 into all-notes-off for the source", () => {
    expect(parse(0xb2, 120, 0)).toEqual({ type: "allNotesOff", time: 12.5, source: "in1" });
    expect(parse(0xb0, 123, 0)).toEqual({ type: "allNotesOff", time: 12.5, source: "in1" });
  });

  it("ignores other messages", () => {
    expect(parse(0xb0, 1, 50)).toBeNull(); // mod wheel
    expect(parse(0xe0, 0, 64)).toBeNull(); // pitch bend
    expect(parse(0xf8)).toBeNull(); // clock
  });
});

// A fake Web MIDI: inputs that record whether they were opened
function fakeMidi(names: string[]) {
  const inputs = new Map<string, any>();
  const access: any = { inputs, onstatechange: null };
  const add = (id: string) =>
    inputs.set(id, {
      id,
      name: id,
      state: "connected",
      opened: false,
      onmidimessage: null,
      open: vi.fn(async function (this: any) {
        this.opened = true;
      }),
      close: vi.fn(async function (this: any) {
        this.opened = false;
      }),
    });
  names.forEach(add);
  vi.stubGlobal("navigator", { requestMIDIAccess: async () => access });
  return { access, inputs, add };
}

describe("createMidiSource", () => {
  afterEach(() => vi.unstubAllGlobals());

  const setUp = async (names: string[]) => {
    const fake = fakeMidi(names);
    const events: InputEvent[] = [];
    const statuses: MidiStatus[] = [];
    const midi = createMidiSource(
      e => events.push(e),
      s => statuses.push(s),
    );
    await midi.start();
    const last = () => statuses[statuses.length - 1] as Extract<MidiStatus, { kind: "ready" }>;
    return { ...fake, midi, events, last };
  };

  it("lists inputs without opening any, also when one appears later", async () => {
    const { inputs, access, add, last } = await setUp(["a"]);
    expect(last()).toMatchObject({ inputs: [{ id: "a", name: "a" }], connected: null });
    add("b");
    access.onstatechange();
    expect(last().inputs.map(i => i.id)).toEqual(["a", "b"]);
    expect(last().connected).toBe(null);
    for (const input of inputs.values()) {
      expect(input.open).not.toHaveBeenCalled();
      expect(input.onmidimessage).toBe(null);
    }
  });

  it("opens an input only on connect, and switches or disconnects cleanly", async () => {
    const { inputs, midi, events, last } = await setUp(["a", "b"]);
    await midi.connect("a");
    expect(inputs.get("a").opened).toBe(true);
    expect(last().connected).toBe("a");
    inputs.get("a").onmidimessage({ data: [0x90, 60, 80], timeStamp: 5 });
    expect(events.at(-1)).toMatchObject({ type: "noteOn", note: 60, source: "a" });

    await midi.connect("b");
    expect(inputs.get("a").opened).toBe(false);
    expect(inputs.get("a").onmidimessage).toBe(null);
    expect(events.at(-1)).toMatchObject({ type: "allNotesOff", source: "a" });
    expect(last().connected).toBe("b");

    midi.disconnect();
    expect(inputs.get("b").opened).toBe(false);
    expect(last().connected).toBe(null);
  });

  it("drops an unplugged input and doesn't reconnect when it returns", async () => {
    const { inputs, access, midi, last } = await setUp(["a"]);
    await midi.connect("a");
    inputs.get("a").state = "disconnected";
    access.onstatechange();
    expect(last()).toMatchObject({ connected: null, inputs: [], problem: "a was disconnected" });
    inputs.get("a").state = "connected";
    access.onstatechange();
    expect(last().connected).toBe(null);
    expect(inputs.get("a").open).toHaveBeenCalledTimes(1);
  });

  it("says so when an input can't be opened", async () => {
    const { inputs, midi, last } = await setUp(["a"]);
    inputs.get("a").open = async () => {
      throw new Error("in use");
    };
    await midi.connect("a");
    expect(last().connected).toBe(null);
    expect(last().problem).toMatch(/another app/);
  });
});
