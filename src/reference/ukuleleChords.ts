// Reference page: ukulele chord shapes in standard tuning. The shapes and fingerings are data, since they're
// convention; the notes each one sounds are worked out from the tuner's tuning and spelled from the chord templates
// (chordFormula). tests/ukuleleChords.test.ts checks that every shape sounds its chord and nothing else.
import { chordFormula } from "../theory/chordFormula";
import { requireTemplate } from "../theory/chords";
import { chromaOf, prettyAcc, ROOT_MAJOR, ROOT_MINOR } from "../theory/spelling";
import { stringMidi, tuningById } from "../tuner/tunings";
import { chordDiagramSvg } from "../views/fretboard";
import { esc } from "../views/html";
import type { ReferencePage } from "./pages";

/** The frets, then the fingers, on the strings G C E A: "0232 0132" */
type Shape = string;

/** Each chord type's shapes on the twelve roots, from C up */
export const UKULELE_SHAPES: Readonly<Record<string, readonly Shape[]>> = {
  M: [
    ...["0003 0003", "1114 1114", "2220 1230", "0331 0341", "4442 2341", "2010 2010"],
    ...["3121 3121", "0232 0132", "5343 3121", "2100 2100", "3211 3211", "4322 3211"],
  ],
  m: [
    ...["0333 0111", "1104 1204", "2210 2310", "3321 3421", "0432 0321", "1013 1024"],
    ...["2120 2130", "0231 0231", "4342 3241", "2000 2000", "3111 3111", "4222 3111"],
  ],
  "7": [
    ...["0001 0001", "1112 1112", "2223 1112", "3334 1112", "1202 1203", "2310 2310"],
    ...["3424 2314", "0212 0213", "1323 1324", "0100 0100", "1211 1211", "2322 1211"],
  ],
  m7: [
    ...["3333 1111", "1102 1203", "2213 2314", "3324 2314", "0202 0102", "1313 1314"],
    ...["2424 1314", "0211 0211", "1322 1322", "0000 0000", "1111 1111", "2222 1111"],
  ],
  maj7: [
    ...["0002 0002", "1113 1113", "2224 1113", "3335 1113", "1302 1302", "2413 2413"],
    ...["3524 2413", "0222 0111", "1333 1234", "1100 1200", "3210 3210", "4321 4321"],
  ],
  sus4: [
    ...["0013 0013", "1124 1124", "0230 0120", "1341 1341", "2402 1302", "3011 3011"],
    ...["4122 4123", "0233 0123", "1344 1234", "2200 1200", "3311 3411", "4422 3411"],
  ],
  sus2: [
    ...["0233 0123", "1344 1234", "2200 1200", "3311 3411", "4422 3411", "0013 0013"],
    ...["1124 1124", "0230 0120", "1341 1341", "2402 1302", "3011 3011", "4122 4123"],
  ],
  dim7: [
    ...["2323 1324", "0101 0102", "1212 1324", "2323 1324", "0101 0102", "1212 1324"],
    ...["2323 1324", "0101 0102", "1212 1324", "2323 1324", "0101 0102", "1212 1324"],
  ],
};

const STRINGS = tuningById("ukulele").strings.map(stringMidi);

/** A chord's shape as it sounds: each string's fret, finger and note, spelled from the chord's root */
export function ukuleleChord(type: string, pc: number) {
  const template = requireTemplate(type);
  const root = (template.minor ? ROOT_MINOR : ROOT_MAJOR)[pc];
  const tones = chordFormula(type, `${root}4`);
  const [frets, fingers] = UKULELE_SHAPES[type][pc].split(" ");
  return {
    symbol: prettyAcc(root + template.symbol),
    strings: STRINGS.map((open, i) => {
      const fret = Number(frets[i]);
      const tone = tones.find(t => (t.midi - open - fret) % 12 === 0);
      return { fret, finger: Number(fingers[i]), note: tone?.note ?? "?", root: tone === tones[0] };
    }),
  };
}

function figure(type: string, pc: number): string {
  const { symbol, strings } = ukuleleChord(type, pc);
  const label = `${symbol}: ${strings.map(s => `${s.note} ${s.fret ? `fret ${s.fret}` : "open"}`).join(", ")}`;
  return `<figure class="refShape" data-key="${pc}"><figcaption>${esc(symbol)}</figcaption>${chordDiagramSvg(strings, label)}</figure>`;
}
const shapes = (type: string) =>
  `<div class="refShapes">${UKULELE_SHAPES[type].map((_, pc) => figure(type, pc)).join("")}</div>`;

/** "C♯ / D♭" where the chord types spell a root differently */
const rootName = (pc: number) => [...new Set([ROOT_MAJOR[pc], ROOT_MINOR[pc]])].map(prettyAcc).join(" / ");
const rootPicker = () =>
  `<label class="pick refKeyPick">Root <select data-key-pick><option value="">All roots</option>` +
  ROOT_MAJOR.map(r => chromaOf(r))
    .map(pc => `<option value="${pc}">${esc(rootName(pc))}</option>`)
    .join("") +
  `</select></label>`;

export const UKULELE_CHORDS: ReferencePage = {
  id: "ukulele",
  title: "Ukulele chords",
  intro: `
<p>Chord shapes for a ukulele in standard tuning, G C E A. The strings run left to right as you face the front of the instrument, with the G string on the left. The thick line at the top is the nut.</p>
<ul>
<li>A dot is a fretted note, and the number in it is the finger: 1 index, 2 middle, 3 ring, 4 little.</li>
<li>A bar joining dots is one finger across several strings.</li>
<li>A circle above the nut is an open string.</li>
<li>A number to the left is the fret the diagram starts from, when that isn't the first.</li>
<li>The note each string sounds is written under it. The root is in yellow.</li>
</ul>
<p>Most chords can be played in several places. These are common shapes near the nut, and other fingerings work too.</p>
${rootPicker()}`,
  sections: [
    { id: "major", title: "Major", html: shapes("M") },
    { id: "minor", title: "Minor", html: shapes("m") },
    {
      id: "seventh",
      title: "Seventh",
      html: `<p>The dominant seventh: a major triad with a minor seventh. With four strings, a shape sometimes leaves out the fifth, as F7 does here.</p>${shapes("7")}`,
    },
    { id: "minor-seventh", title: "Minor seventh", html: shapes("m7") },
    { id: "major-seventh", title: "Major seventh", html: shapes("maj7") },
    { id: "sus4", title: "Suspended fourth", html: shapes("sus4") },
    {
      id: "sus2",
      title: "Suspended second",
      html: `<p>A sus2 chord has the same notes as the sus4 chord a fifth above it, so the shapes are the same: Csus2 is Gsus4.</p>${shapes("sus2")}`,
    },
    {
      id: "dim7",
      title: "Diminished seventh",
      html: `<p>A diminished seventh divides the octave evenly, so each shape is four chords, one for each of its notes. Three shapes cover all twelve roots.</p>${shapes("dim7")}`,
    },
  ],
};
