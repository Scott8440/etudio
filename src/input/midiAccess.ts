// Opens Web MIDI in a hidden frame, so that it can be given back. On Windows a MIDI port is held by one app at a time,
// and Chrome opens every port, not only the ones a page uses, as soon as the page asks for access. Closing a port
// doesn't release it: Chrome holds them all until the document that asked goes away. Removing the frame does that
// without reloading the page.

export interface MidiSession {
  access: MIDIAccess;
  /** Turns an event's timeStamp, counted from when the frame was made, into the page's performance.now() clock. */
  pageTime(timeStamp: number): number;
  /** Gives every port back to other apps. */
  end(): void;
}

/** Asks for MIDI access; rejects if it's refused. */
export async function openMidiSession(): Promise<MidiSession> {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "MIDI access";
  const loaded = new Promise(resolve => (frame.onload = resolve));
  document.body.append(frame);
  try {
    await loaded;
    const win = frame.contentWindow as Window & typeof globalThis;
    const offset = win.performance.timeOrigin - performance.timeOrigin;
    const access = await win.navigator.requestMIDIAccess({ sysex: false });
    return { access, pageTime: t => t + offset, end: () => frame.remove() };
  } catch (e) {
    frame.remove();
    throw e;
  }
}
