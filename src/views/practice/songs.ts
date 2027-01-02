// Song practice's panel: the chords on a wheel that turns as they're played, the one to play in the middle.
import { songKey, songName, type SongState } from "../../exercises/songs";
import type { ChordPrompt } from "../../exercises/chordPrompt";
import { buildKey, prettyAcc, requireTemplate } from "../../theory";
import { chordSymbolHtml } from "../chordName";
import { esc } from "../html";
import { chordName, describeMiss, inversionName } from "./chords";
import type { PracticeDisplay } from "./view";

/** The chords shown, by how far they are from the one to play */
const PLACES = [-2, -1, 0, 1, 2];

/** A song's chord: its symbol, with the bass of a required inversion ("C/E"), or a small "root" for root position */
export function songChordHtml(c: ChordPrompt): string {
  const inv = c.inversion;
  return (
    chordSymbolHtml(c.root, requireTemplate(c.type).symbol, inv?.number ? inv.bass : "") +
    (inv?.number === 0 ? `<span class="rootPos">root</span>` : "")
  );
}

/** A chord's numeral in the song's key: "♭VII", "iiø7" with what follows the numeral raised */
function numeralHtml(numeral: string): string {
  const [, base, rest] = numeral.match(/^(.*?[IViv]+[°ø+]?)(.*)$/u) ?? ["", numeral, ""];
  return `<span class="whRoman">${esc(base)}${rest ? `<span class="ext">${esc(rest)}</span>` : ""}</span>`;
}

/** Names longer than this ("F♯m7♭5/E") are drawn smaller on the wheel */
const LONG_NAME = 7;

/** `turned`: the chord just changed, so the wheel turns to it */
export function songWheelHtml(s: SongState, turned: boolean): string {
  const n = s.prompts.length;
  const items = PLACES.map(p => {
    const i = (((s.index + p) % n) + n) % n;
    const c = s.prompts[i];
    const played = p === -1 && s.lastPlayed ? " played" : "";
    // A line above a section's first chord, and a thick one above the song's, where it starts over
    const line = i === 0 ? "whSeam" : s.starts.includes(i) ? "whSeam section" : "";
    const seam = line ? `<div class="${line}" data-place="${p}"></div>` : "";
    return (
      seam +
      `<div class="whItem${played}" data-place="${p}"><span class="whChord${chordName(c).length > LONG_NAME ? " long" : ""}"><span class="whNum">${i + 1}</span>` +
      `${songChordHtml(c)}</span>${c.roman ? numeralHtml(c.roman.numeral) : ""}</div>`
    );
  });
  return `<div class="songWheel${turned ? " turned" : ""}">${items.join("")}</div>`;
}

export function songDisplay(s: SongState, turned: boolean): PracticeDisplay {
  const key = songKey(s),
    own = buildKey(s.song.key ?? "");
  const inKey = key
    ? ` in ${prettyAcc(key.tonic)} ${key.mode}` +
      (own && s.keyValue !== s.song.key ? ` (from ${prettyAcc(own.tonic)})` : "")
    : "";
  const inversion = s.prompts[s.index].inversion;
  return {
    label: "Play the chord in the middle",
    promptHtml: songWheelHtml(s, turned),
    size: "wheel",
    sub:
      `${songName(s.song)}${inKey} · chord ${s.index + 1} of ${s.prompts.length}` +
      (inversion ? ` · ${inversionName(inversion.number)}` : ""),
    status: s.attempt ? "wrong" : "waiting",
    feedback: s.attempt ? "✗ " + describeMiss(s.prompts[s.index], s.attempt, key) : "",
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
