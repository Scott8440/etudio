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
  vi.stubGlobal("navigator", { requestMIDIAccess: () => {} });
  const end = vi.fn();
  // The frame's clock started 1000 ms after the page's
  const openSession = vi.fn(async () => ({ access, pageTime: (t: number) => t + 1000, end }));
  return { access, inputs, add, end, openSession };
}

describe("createMidiSource", () => {
  afterEach(() => vi.unstubAllGlobals());

  const setUp = (names: string[]) => {
    const fake = fakeMidi(names);
    const events: InputEvent[] = [];
    const statuses: MidiStatus[] = [];
    const midi = createMidiSource(
      e => events.push(e),
      s => statuses.push(s),
      fake.openSession,
    );
    midi.start();
    return { ...fake, midi, events, last: () => statuses[statuses.length - 1] };
  };

  it("asks for no MIDI access until Connect is pressed", async () => {
    const { midi, openSession, last } = setUp(["a"]);
    expect(openSession).not.toHaveBeenCalled();
    expect(last()).toMatchObject({ kind: "off" });
    await midi.connect({ id: "a", name: "a" });
    expect(openSession).toHaveBeenCalledTimes(1);
    expect(last()).toMatchObject({ kind: "ready", connected: "a" });
  });

  it("lists the inputs without opening any when none is chosen or the chosen one is missing", async () => {
    const { inputs, access, add, midi, last } = setUp(["a"]);
    await midi.connect(null);
    expect(last()).toMatchObject({ inputs: [{ id: "a", name: "a" }], connected: null, missing: false });
    await midi.connect({ id: "a", name: "gone" });
    expect(last()).toMatchObject({ connected: null, missing: true });
    add("b");
    access.onstatechange();
    expect(last()).toMatchObject({ inputs: [{ id: "a" }, { id: "b" }], connected: null });
    for (const input of inputs.values()) expect(input.open).not.toHaveBeenCalled();
  });

  it("goes by name when the ids have moved", async () => {
    const { inputs, midi, last } = setUp(["input-0", "input-1"]);
    inputs.get("input-0").name = "keyboard";
    inputs.get("input-1").name = "loop";
    await midi.connect({ id: "input-0", name: "loop" });
    expect(last()).toMatchObject({ connected: "input-1" });
    expect(inputs.get("input-0").open).not.toHaveBeenCalled();
  });

  it("reports notes on the page's clock", async () => {
    const { inputs, midi, events } = setUp(["a"]);
    await midi.connect({ id: "a", name: "a" });
    inputs.get("a").onmidimessage({ data: [0x90, 60, 80], timeStamp: 5 });
    expect(events.at(-1)).toMatchObject({ type: "noteOn", note: 60, source: "a", time: 1005 });
  });

  it("switches inputs, and gives up MIDI access on disconnect", async () => {
    const { inputs, midi, events, end, openSession, last } = setUp(["a", "b"]);
    await midi.connect({ id: "a", name: "a" });
    await midi.connect({ id: "b", name: "b" });
    expect(inputs.get("a").opened).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: "allNotesOff", source: "a" });
    expect(last()).toMatchObject({ connected: "b" });
    expect(end).not.toHaveBeenCalled();

    midi.disconnect();
    expect(events.at(-1)).toMatchObject({ type: "allNotesOff", source: "b" });
    expect(end).toHaveBeenCalledTimes(1);
    expect(last()).toMatchObject({ kind: "off" });

    await midi.connect({ id: "b", name: "b" });
    expect(openSession).toHaveBeenCalledTimes(2);
    expect(last()).toMatchObject({ connected: "b" });
  });

  it("gives access back when Disconnect comes while the browser is still asking", async () => {
    const { midi, end, last } = setUp(["a"]);
    const connecting = midi.connect({ id: "a", name: "a" });
    midi.disconnect();
    await connecting;
    expect(end).toHaveBeenCalledTimes(1);
    expect(last()).toMatchObject({ kind: "off" });
  });

  it("lets go of MIDI when the input is unplugged or can't be opened", async () => {
    const { inputs, access, midi, end, last } = setUp(["a"]);
    await midi.connect({ id: "a", name: "a" });
    inputs.get("a").state = "disconnected";
    access.onstatechange();
    expect(last()).toEqual({ kind: "off", problem: "a was disconnected" });
    expect(end).toHaveBeenCalledTimes(1);

    inputs.get("a").state = "connected";
    inputs.get("a").open = async () => {
      throw new Error("in use");
    };
    await midi.connect({ id: "a", name: "a" });
    expect(last()).toMatchObject({ kind: "off", problem: expect.stringMatching(/another app/) });
    expect(end).toHaveBeenCalledTimes(2);
  });
});
