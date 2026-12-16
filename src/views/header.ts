// Header and footer controls: MIDI status, input picker and Connect button, pedal light, key selector, keyboard octave.
import type { MidiInputInfo, MidiStatus } from "../input/midi";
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
    /** The input picked last time, which Connect goes to when it's there */
    remembered: MidiInputInfo | null;
    /** With null, only lists the inputs */
    connect(want: MidiInputInfo | null): void;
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
  let wanted = midi.remembered; // the input chosen in the list, or last time
  let connected: string | null = null;
  let busy = false;
  let listed = false; // MIDI access is held and the inputs are in the list

  const updateButton = () => {
    // With the inputs listed, the button lets go of MIDI unless another input is picked
    const letsGo = listed && (!select.value || select.value === connected);
    button.textContent = busy ? "Connecting…" : !letsGo ? "Connect" : connected ? "Disconnect" : "Cancel";
    button.disabled = busy;
    button.title = letsGo
      ? "Stop using MIDI, so other apps can use the keyboard"
      : "Listen to a MIDI input. If Ableton needs the keyboard, open Ableton first: the browser takes every free MIDI port";
  };
  select.onchange = () => {
    select.blur();
    const picked = select.selectedOptions[0];
    wanted = select.value ? { id: select.value, name: picked.text } : null;
    updateButton();
  };
  button.onclick = () => {
    button.blur();
    if (!listed) midi.connect(wanted);
    else if (!select.value || select.value === connected) midi.disconnect();
    else midi.connect({ id: select.value, name: select.selectedOptions[0].text });
  };

  return {
    showMidiStatus(status) {
      listed = status.kind === "ready";
      els.inputs.hidden = !listed && status.kind !== "off";
      picker.hidden = !listed;
      switch (status.kind) {
        case "requesting":
          setStatus("", "Requesting MIDI access…");
          break;
        case "off":
          connected = null;
          busy = false;
          updateButton();
          setStatus(status.problem ? "err" : "", status.problem ?? "MIDI not connected");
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
          const choice = status.connecting ?? connected ?? wanted?.id;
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
          else if (!inputs.length) setStatus("err", "No MIDI inputs found — plug one in");
          else if (status.missing) setStatus("err", "Your last MIDI input isn't available: choose another");
          else setStatus("err", "Choose a MIDI input and press Connect");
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
