// Song practice's panel: the chords on a wheel that turns as they're played, the one to play in the middle.
import { songName, type SongState } from "../../exercises/songs";
import { requireTemplate } from "../../theory";
import { chordSymbolHtml } from "../chordName";
import { describeMiss } from "./chords";
import type { PracticeDisplay } from "./view";

/** The chords shown, by how far they are from the one to play */
const PLACES = [-2, -1, 0, 1, 2];

/** `turned`: the chord just changed, so the wheel turns to it */
export function songWheelHtml(s: SongState, turned: boolean): string {
  const n = s.prompts.length;
  const items = PLACES.map(p => {
    const i = (((s.index + p) % n) + n) % n;
    const c = s.prompts[i];
    const played = p === -1 && s.lastPlayed ? " played" : "";
    // The song starts over here: a thick line above its first chord
    const seam = i === 0 ? `<div class="whSeam" data-place="${p}"></div>` : "";
    return (
      seam +
      `<div class="whItem${played}" data-place="${p}"><span class="whChord"><span class="whNum">${i + 1}</span>` +
      `${chordSymbolHtml(c.root, requireTemplate(c.type).symbol)}</span></div>`
    );
  });
  return `<div class="songWheel${turned ? " turned" : ""}">${items.join("")}</div>`;
}

export function songDisplay(s: SongState, turned: boolean): PracticeDisplay {
  return {
    label: "Play the chord in the middle",
    promptHtml: songWheelHtml(s, turned),
    size: "wheel",
    sub: `${songName(s.song)} · chord ${s.index + 1} of ${s.prompts.length}`,
    status: s.attempt ? "wrong" : "waiting",
    feedback: s.attempt ? "✗ " + describeMiss(s.prompts[s.index], s.attempt, null) : "",
    score:
      s.chordsAnswered || s.passes
        ? `${s.chordsFirstTry} / ${s.chordsAnswered} chords right first time` +
          (s.passes ? ` · ${s.passes}× through` : "")
        : "",
  };
}

/** Before any song has been entered */
export const noSongDisplay: PracticeDisplay = {
  label: "Practise the chords of a song",
  promptHtml: "",
  size: "wheel",
  sub: "No songs yet. Press New song and enter its chords.",
  status: "waiting",
  feedback: "",
  score: "",
  skipHidden: true,
};
