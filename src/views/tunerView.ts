// The Tuner page: the note, a scale from 50 cents flat to 50 sharp with a marker on it, the tuning's strings to pick
// from, and the options. DOM only; the mode (src/modes/tuner.ts) listens and works out what to show.
import { FLAT, prettyAcc, SHARP } from "../theory/spelling";
import type { Reading } from "../tuner/tracker";
import { A4_RANGE, tuningById, TUNINGS, type TunerOptions } from "../tuner/tunings";
import { esc } from "./html";

export interface TunerModel {
  state: "off" | "asking" | "on";
  /** The picked string's note is sounding, and the microphone ignored */
  playing: boolean;
  /** Why it isn't listening, if something went wrong */
  problem: string;
  options: TunerOptions;
  /** The string picked to tune, or null to go by the closest note */
  locked: number | null;
  reading: Reading | null;
}

export interface TunerActions {
  /** Start or stop listening */
  toggle(): void;
  /** Tune this string only (again: back to the closest note) */
  pickString(index: number): void;
  /** Play the picked string's note */
  hear(): void;
  setOptions(options: Partial<TunerOptions>): void;
}

export interface TunerView {
  show(actions: TunerActions): void;
  render(model: TunerModel): void;
  clear(): void;
}

/** A note as HTML: the name with its octave lowered, "E♭₂" */
const noteHtml = (name: string, octave: string) => `${esc(prettyAcc(name))}<sub>${esc(octave)}</sub>`;
const splitNote = (note: string) => [note.slice(0, -1), note.slice(-1)] as const;

/** The note a reading is measured against, spelled as the tuning does; between its strings, with
 *  flats if the tuning has them, else sharps */
export function readingNote({ target, string }: Reading, strings: readonly string[]) {
  return string != null
    ? splitNote(strings[string])
    : ([
        (strings.some(s => s.includes("b")) ? FLAT : SHARP)[target % 12],
        String(Math.floor(target / 12) - 1),
      ] as const);
}

/** What to do about a reading, in words */
export function advice({ cents, inTune }: Reading): string {
  if (inTune) return "In tune";
  const off = Math.abs(cents);
  const by = off < 100 ? `${off} cent${off === 1 ? "" : "s"}` : `${(off / 100).toFixed(1)} semitones`;
  return cents < 0 ? `${by} flat: tune up` : `${by} sharp: tune down`;
}

const tuningOptions = () =>
  [...new Set(TUNINGS.map(t => t.instrument))]
    .map(
      instrument =>
        `<optgroup label="${esc(instrument)}">` +
        TUNINGS.filter(t => t.instrument === instrument)
          .map(t => `<option value="${esc(t.id)}">${esc(`${t.instrument}: ${t.name}`)}</option>`)
          .join("") +
        `</optgroup>`,
    )
    .join("");

const ticks = () =>
  Array.from({ length: 11 }, (_, i) => `<i${i % 5 ? "" : ' class="major"'} style="left:${i * 10}%"></i>`).join("");

export function createTunerView(root: HTMLElement): TunerView {
  let actions: TunerActions | null = null;
  /** The tuning whose strings are drawn, so taps don't land on buttons being replaced */
  let drawn = "";

  const part = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-part="${name}"]`)!;
  function setText(name: string, text: string) {
    const el = part(name);
    if (el.textContent !== text) el.textContent = text;
  }

  return {
    show(a) {
      actions = a;
      drawn = "";
      root.innerHTML =
        `<div class="tnNote" data-part="note"></div>` +
        `<div class="tnAdvice" data-part="advice" role="status"></div>` +
        `<div class="tnScale" aria-hidden="true"><div class="tnGood"></div>${ticks()}<b data-part="marker"></b></div>` +
        `<div class="tnEnds" aria-hidden="true"><span>50 cents flat</span><span>50 cents sharp</span></div>` +
        `<div class="tnStrings" data-part="strings" role="group" aria-label="Strings"></div>` +
        `<p class="tnHint" data-part="hint"></p>` +
        `<div class="tnActions"><button class="tnStart" data-part="toggle"></button>` +
        `<button data-part="hear">Play the note</button></div>` +
        `<div class="tnOptions"><label class="pick">Tuning <select data-part="tuning">${tuningOptions()}</select></label>` +
        `<label class="pick" title="The pitch the tuner counts as A4">A4 (Hz) <input type="number" data-part="a4" ` +
        `min="${A4_RANGE.min}" max="${A4_RANGE.max}" step="1" /></label></div>`;
      // Buttons and the select let go of focus, so Space stays the pedal
      root.onclick = e => {
        const button = (e.target as HTMLElement).closest("button");
        if (!button) return;
        button.blur();
        if (button.dataset.string) a.pickString(Number(button.dataset.string));
        else if (button.dataset.part === "toggle") a.toggle();
        else a.hear();
      };
      const tuning = part<HTMLSelectElement>("tuning"),
        a4 = part<HTMLInputElement>("a4");
      tuning.onchange = () => {
        tuning.blur();
        a.setOptions({ tuning: tuning.value });
      };
      a4.onchange = () => {
        if (a4.value) a.setOptions({ a4: a4.valueAsNumber });
        a4.blur();
      };
      a4.onblur = () => (a4.value = a4.dataset.saved ?? a4.value);
    },
    render({ state, playing, problem, options, locked, reading }) {
      if (!actions) return;
      const { strings } = tuningById(options.tuning);
      if (drawn !== options.tuning) {
        drawn = options.tuning;
        part("strings").innerHTML = strings
          .map((s, i) => `<button data-string="${i}" aria-pressed="false">${noteHtml(...splitNote(s))}</button>`)
          .join("");
      }
      const a4 = part<HTMLInputElement>("a4");
      a4.dataset.saved = String(options.a4);
      if (document.activeElement !== a4) a4.value = a4.dataset.saved;
      part<HTMLSelectElement>("tuning").value = options.tuning;

      const tone = !reading ? "" : reading.inTune ? "good" : "off";
      root.dataset.tone = tone;
      root.dataset.live = String(!!reading?.live);
      // With nothing heard yet, the string picked is still the note to aim for
      const note = reading ? readingNote(reading, strings) : locked != null ? splitNote(strings[locked]) : null;
      const html = note ? noteHtml(...note) : "–";
      if (part("note").innerHTML !== html) part("note").innerHTML = html;
      setText(
        "advice",
        problem ||
          (reading
            ? advice(reading)
            : playing
              ? "Playing the note"
              : state === "asking"
                ? "Waiting for the microphone…"
                : state === "on"
                  ? strings.length
                    ? "Pluck a string"
                    : "Play a note"
                  : "Press Start to listen through the microphone"),
      );
      const marker = part("marker");
      marker.hidden = !reading;
      if (reading) marker.style.left = `${50 + Math.max(-50, Math.min(50, reading.cents))}%`;
      for (const b of root.querySelectorAll<HTMLElement>("[data-string]")) {
        const i = Number(b.dataset.string);
        b.classList.toggle("locked", i === locked);
        b.classList.toggle("heard", i === reading?.string);
        b.setAttribute("aria-pressed", String(i === locked));
      }
      setText(
        "hint",
        !strings.length
          ? ""
          : locked == null
            ? "Showing the closest note. Tap a string to tune only that one."
            : "Tuning this string only. Tap it again to go back to the closest note.",
      );
      setText("toggle", state === "off" ? "Start" : "Stop");
      part("toggle").classList.toggle("running", state !== "off");
      part("hear").hidden = !strings.length;
      part<HTMLButtonElement>("hear").disabled = locked == null;
    },
    clear() {
      actions = null;
      root.onclick = null;
      root.innerHTML = "";
    },
  };
}
