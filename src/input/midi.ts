// Web MIDI input source. Access only lists the inputs; one is opened (connected) only when the player picks it and
// presses Connect, never by itself when it appears. Opening a port can take it from another app (on Windows a port
// is held by one app at a time), hence the explicit step.
import type { Emit, InputEvent } from "./events";

/** Turns one raw MIDI message into an input event, or null for messages we ignore. */
export function parseMidiMessage(data: ArrayLike<number>, time: number, source: string): InputEvent | null {
  const status = data[0],
    d1 = data[1],
    d2 = data[2];
  const type = status & 0xf0,
    channel = status & 0x0f;
  // Note-on with velocity 0 counts as a note-off
  if (type === 0x90 && d2 > 0) return { type: "noteOn", note: d1, velocity: d2, time, source, channel };
  if (type === 0x80 || (type === 0x90 && d2 === 0))
    return { type: "noteOff", note: d1, velocity: d2, time, source, channel };
  if (type === 0xb0) {
    if (d1 === 64) return { type: "pedal", down: d2 >= 64, time, source, channel };
    if (d1 === 120 || d1 === 123) return { type: "allNotesOff", time, source };
  }
  return null;
}

export interface MidiInputInfo {
  id: string;
  name: string;
}

export type MidiStatus =
  | { kind: "requesting" }
  | { kind: "unsupported" }
  | { kind: "denied"; framed: boolean }
  | {
      kind: "ready";
      inputs: MidiInputInfo[];
      /** The input connected now, or null */
      connected: string | null;
      /** An input being opened */
      connecting: string | null;
      /** Why the last connection failed or ended, if it did */
      problem?: string;
    };

export interface MidiSource {
  /** Asks for MIDI access (again, after a denial) and lists the inputs; connects to none. */
  start(): Promise<void>;
  /** Opens this input and listens to it, closing any other. */
  connect(id: string): Promise<void>;
  /** Closes the connected input, releasing its notes. */
  disconnect(): void;
}

export function createMidiSource(emit: Emit, onStatus: (status: MidiStatus) => void): MidiSource {
  let access: MIDIAccess | null = null;
  let connected: MIDIInput | null = null;
  let connecting: string | null = null;
  let attempt = 0; // counts connects and disconnects, so an open that finishes late knows it's been overtaken
  let problem: string | undefined;

  const nameOf = (input: MIDIInput) => input.name || "MIDI input";

  function report() {
    if (!access) return;
    const inputs: MidiInputInfo[] = [];
    for (const input of access.inputs.values())
      if (input.state === "connected") inputs.push({ id: input.id, name: nameOf(input) });
    onStatus({ kind: "ready", inputs, connected: connected?.id ?? null, connecting, problem });
  }

  function release(input: MIDIInput) {
    input.onmidimessage = null;
    input.close().catch(() => {});
    emit({ type: "allNotesOff", time: performance.now(), source: input.id });
  }

  function onStateChange() {
    // The connected input was unplugged: drop it, and don't take it back by itself when it returns
    if (connected && connected.state !== "connected") {
      problem = `${nameOf(connected)} was disconnected`;
      release(connected);
      connected = null;
    }
    report();
  }

  return {
    async start() {
      if (!navigator.requestMIDIAccess) {
        onStatus({ kind: "unsupported" });
        return;
      }
      try {
        access = await navigator.requestMIDIAccess({ sysex: false });
        access.onstatechange = onStateChange;
        report();
      } catch {
        onStatus({ kind: "denied", framed: window.top !== window });
      }
    },
    async connect(id) {
      const input = access?.inputs.get(id);
      if (!input || input.state !== "connected" || connected?.id === id) return;
      const mine = ++attempt;
      if (connected) release(connected);
      connected = null;
      connecting = id;
      problem = undefined;
      report();
      try {
        await input.open();
      } catch {
        if (mine === attempt) {
          connecting = null;
          problem = `Couldn't open ${nameOf(input)}: another app may be using it`;
          report();
        }
        return;
      }
      // Another input was picked, or Disconnect pressed, while it opened
      if (mine !== attempt) {
        if (connecting !== id) input.close().catch(() => {});
        return;
      }
      connecting = null;
      connected = input;
      input.onmidimessage = e => {
        if (connected !== input || !e.data) return;
        const event = parseMidiMessage(e.data, e.timeStamp, input.id);
        if (event) emit(event);
      };
      report();
    },
    disconnect() {
      attempt++;
      connecting = null;
      problem = undefined;
      if (connected) release(connected);
      connected = null;
      report();
    },
  };
}
