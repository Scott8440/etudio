// Header and footer controls: MIDI status, input picker and Connect button, pedal light, key selector, keyboard octave.
import type { MidiStatus } from "../input/midi";
import { KEY_MAJORS, KEY_MINORS, prettyAcc } from "../theory";

export interface HeaderView {
  showMidiStatus(status: MidiStatus): void;
  setPedal(down: boolean): void;
  setOctave(octave: number): void;
}
export function createHeaderView(
  els: {
    statusDot: HTMLElement;
    statusText: HTMLElement;
    inputs: HTMLElement;
    retry: HTMLElement;
    pedal: HTMLElement;
    kbdOct: HTMLElement;
  },
  midi: {
    /** The input picked last time, chosen in the list when it's there (but not connected) */
    remembered: string | null;
    connect(id: string): void;
    disconnect(): void;
  },
): HeaderView {
  const setStatus = (kind: string, text: string) => {
    els.statusDot.className = "dot " + kind;
    els.statusText.textContent = text;
  };

  // The input picker: a list of the inputs and a Connect / Disconnect button
  const select = document.createElement("select");
  select.id = "midiInput";
  select.title = "MIDI input";
  const button = document.createElement("button");
  button.id = "midiConnect";
  const picker = document.createElement("label");
  picker.className = "pick";
  picker.append(select);
  els.inputs.append(picker, button);
  els.inputs.hidden = true;
  let wanted = midi.remembered; // the input chosen in the list
  let connected: string | null = null;
  let busy = false;

  const updateButton = () => {
    const showingConnected = connected !== null && select.value === connected;
    button.textContent = busy ? "Connecting…" : showingConnected ? "Disconnect" : "Connect";
    button.disabled = busy || (!showingConnected && !select.value);
    button.title = showingConnected ? "Stop listening to this input" : "Listen to the chosen MIDI input";
  };
  select.onchange = () => {
    select.blur();
    wanted = select.value || null;
    updateButton();
  };
  button.onclick = () => {
    button.blur();
    if (connected !== null && select.value === connected) midi.disconnect();
    else if (select.value) midi.connect(select.value);
  };

  return {
    showMidiStatus(status) {
      if (status.kind !== "ready") els.inputs.hidden = true;
      switch (status.kind) {
        case "requesting":
          setStatus("", "Requesting MIDI access…");
          break;
        case "unsupported":
          setStatus("err", "This browser has no Web MIDI — use Chrome or Edge");
          break;
        case "denied":
          setStatus(
            "err",
            status.framed
              ? "MIDI blocked: this page is inside a preview. Open the file directly in Chrome or Edge."
              : "MIDI access denied. Allow MIDI in the address bar's site settings, then click Retry.",
          );
          els.retry.hidden = false;
          break;
        case "ready": {
          const { inputs } = status;
          connected = status.connected;
          busy = status.connecting !== null;
          const choice = status.connecting ?? connected ?? wanted;
          select.innerHTML = "";
          const none = document.createElement("option");
          none.value = "";
          none.textContent = inputs.length ? "Choose a MIDI input…" : "No MIDI inputs";
          select.append(none);
          for (const input of inputs) {
            const o = document.createElement("option");
            o.value = input.id;
            o.textContent = input.name;
            select.append(o);
          }
          select.value = inputs.some(i => i.id === choice) ? (choice as string) : "";
          select.disabled = busy;
          els.inputs.hidden = false;
          updateButton();
          const name = (id: string | null) => inputs.find(i => i.id === id)?.name ?? "MIDI input";
          if (connected) setStatus("ok", `Connected: ${name(connected)}`);
          else if (busy) setStatus("", `Connecting to ${name(status.connecting)}…`);
          else if (status.problem) setStatus("err", status.problem);
          else if (!inputs.length) setStatus("err", "No MIDI inputs found — plug one in");
          else setStatus("err", "Not connected: choose a MIDI input and press Connect");
          break;
        }
      }
    },
    setPedal(down) {
      els.pedal.classList.toggle("down", down);
    },
    setOctave(octave) {
      els.kbdOct.textContent = "Keyboard octave: C" + octave;
    },
  };
}

/** Fills a key <select> with the 12 major and 12 minor keys, plus "None" unless `withNone` is false. */
export function fillKeySelect(sel: HTMLSelectElement, withNone = true): void {
  const opt = (value: string, text: string) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = text;
    return o;
  };
  if (withNone) sel.append(opt("", "None"));
  const gMaj = document.createElement("optgroup");
  gMaj.label = "Major";
  KEY_MAJORS.forEach(t => gMaj.append(opt(t + ":major", prettyAcc(t) + " major")));
  const gMin = document.createElement("optgroup");
  gMin.label = "Minor";
  KEY_MINORS.forEach(t => gMin.append(opt(t + ":minor", prettyAcc(t) + " minor")));
  sel.append(gMaj, gMin);
}
