// Web MIDI input source. Nothing is asked for until the player presses Connect: asking is enough for Chrome to take
// every free MIDI port, which on Windows locks other apps out of them (see midiAccess.ts). Disconnect gives them back.
import type { Emit, InputEvent } from "./events";
import { openMidiSession, type MidiSession } from "./midiAccess";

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
  | { kind: "unsupported" }
  /** No MIDI access held, so other apps can use every port; `problem` is why the last connection failed or ended */
  | { kind: "off"; problem?: string }
  | { kind: "requesting" }
  | { kind: "denied"; framed: boolean }
  | {
      kind: "ready";
      inputs: MidiInputInfo[];
      /** The input connected now, or null */
      connected: string | null;
      /** An input being opened */
      connecting: string | null;
      /** The input asked for wasn't there */
      missing: boolean;
    };

export interface MidiSource {
  /** Reports whether MIDI can be used here; asks for nothing. */
  start(): void;
  /** Asks for MIDI access if it isn't held, then listens to this input, closing any other. With null, or an input that
   *  isn't there, only lists the inputs. */
  connect(want: MidiInputInfo | null): Promise<void>;
  /** Releases the input's notes and gives up MIDI access, so other apps can use the ports. */
  disconnect(): void;
}

export function createMidiSource(
  emit: Emit,
  onStatus: (status: MidiStatus) => void,
  openSession: () => Promise<MidiSession> = openMidiSession,
): MidiSource {
  let session: MidiSession | null = null;
  let connected: MIDIInput | null = null;
  let connecting: string | null = null;
  let missing = false;
  let attempt = 0; // counts connects and disconnects, so one that finishes late knows it's been overtaken

  const nameOf = (input: MIDIInput) => input.name || "MIDI input";

  /** The input with this id and name, or else this name: Chrome's ids are only places in the list ("input-0"), so an
   *  id from before can belong to another input now. */
  function find(access: MIDIAccess, want: MidiInputInfo) {
    const named = [...access.inputs.values()].filter(i => i.state === "connected" && nameOf(i) === want.name);
    return named.find(i => i.id === want.id) ?? named[0];
  }

  function report() {
    if (!session) return;
    const inputs: MidiInputInfo[] = [];
    for (const input of session.access.inputs.values())
      if (input.state === "connected") inputs.push({ id: input.id, name: nameOf(input) });
    onStatus({ kind: "ready", inputs, connected: connected?.id ?? null, connecting, missing });
  }

  function release() {
    if (!connected) return;
    const input = connected;
    connected = null;
    input.onmidimessage = null;
    input.close().catch(() => {});
    emit({ type: "allNotesOff", time: performance.now(), source: input.id });
  }

  function turnOff(problem?: string) {
    attempt++;
    release();
    connecting = null;
    missing = false;
    if (session) {
      session.access.onstatechange = null;
      session.end();
      session = null;
    }
    onStatus({ kind: "off", problem });
  }

  function onStateChange() {
    // The connected input was unplugged: let go of the rest too, and don't take it back by itself when it returns
    if (connected && connected.state !== "connected") turnOff(`${nameOf(connected)} was disconnected`);
    else report();
  }

  return {
    start() {
      if (!navigator.requestMIDIAccess) onStatus({ kind: "unsupported" });
      else onStatus({ kind: "off" });
    },
    async connect(want) {
      if (!navigator.requestMIDIAccess) return;
      const mine = ++attempt;
      if (!session) {
        onStatus({ kind: "requesting" });
        let opened: MidiSession;
        try {
          opened = await openSession();
        } catch {
          if (mine === attempt) onStatus({ kind: "denied", framed: window.top !== window });
          return;
        }
        // Disconnect, or Connect again, while the browser asked
        if (mine !== attempt) {
          opened.end();
          return;
        }
        session = opened;
        session.access.onstatechange = onStateChange;
      }
      const { access, pageTime } = session;
      const input = want ? find(access, want) : undefined;
      connecting = null;
      missing = want !== null && !input;
      if (input && input === connected) {
        report();
        return;
      }
      release();
      if (!input) {
        report();
        return;
      }
      connecting = input.id;
      report();
      try {
        await input.open();
      } catch {
        if (mine === attempt) turnOff(`Couldn't open ${nameOf(input)}: another app may be using it`);
        return;
      }
      // Another input was picked, or Disconnect pressed, while it opened
      if (mine !== attempt) {
        if (connecting !== input.id) input.close().catch(() => {});
        return;
      }
      connecting = null;
      connected = input;
      input.onmidimessage = e => {
        if (connected !== input || !e.data) return;
        const event = parseMidiMessage(e.data, pageTime(e.timeStamp), input.id);
        if (event) emit(event);
      };
      report();
    },
    disconnect: () => turnOff(),
  };
}
