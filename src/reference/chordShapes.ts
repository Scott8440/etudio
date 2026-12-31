// What the chord shape pages share (guitarChords.ts, ukuleleChords.ts): the notes a shape sounds, a key's chords, and
// the page itself. Each instrument gives its shapes as data and its tuning; notes are spelled from the chord templates
// (chordFormula).
import { Key } from "tonal";
import { chordFormula } from "../theory/chordFormula";
import { requireTemplate } from "../theory/chords";
import { chromaOf, prettyAcc, ROOT_MAJOR, ROOT_MINOR } from "../theory/spelling";
import { stringMidi, tuningById } from "../tuner/tunings";
import { chordDiagramSvg } from "../views/fretboard";
import { esc } from "../views/html";
import { DIATONIC_NUMERALS, MAJOR_KEYS, MINOR_KEYS } from "./diatonicChords";
import type { ReferencePage } from "./pages";

/** The frets, then the fingers, on each string from the one nearest the player's chin: "0232 0132". An "x" is a string
 *  not played. */
type Shape = string;
/** Each chord type's shapes on the twelve roots, from C up */
export type ShapeTable = Readonly<Record<string, readonly Shape[]>>;

export interface ChordInstrument {
  /** The tuner's tuning */
  tuning: string;
  shapes: ShapeTable;
}

/** The usual root for a chord type on pitch class `pc`, outside any key */
const usualRoot = (type: string, pc: number) => (requireTemplate(type).minor ? ROOT_MINOR : ROOT_MAJOR)[pc];

/** A chord's shape as it sounds: each string's fret, finger and note, spelled from the root ("Bb") */
export function shapedChord({ tuning, shapes }: ChordInstrument, type: string, root: string) {
  const tones = chordFormula(type, `${root}4`);
  const [frets, fingers] = shapes[type][chromaOf(root)].split(" ");
  return {
    symbol: prettyAcc(root + requireTemplate(type).symbol),
    strings: tuningById(tuning).strings.map((open, i) => {
      if (frets[i] === "x") return { fret: null, finger: 0, note: "", root: false };
      const fret = Number(frets[i]);
      const tone = tones.find(t => (t.midi - stringMidi(open) - fret) % 12 === 0);
      return { fret, finger: Number(fingers[i]), note: tone?.note ?? "?", root: tone === tones[0] };
    }),
  };
}

/** @param numeral the chord's place in the key, shown above its name */
function figure(instrument: ChordInstrument, type: string, root: string, numeral = ""): string {
  const { symbol, strings } = shapedChord(instrument, type, root);
  const spoken = strings.map(s => (s.fret === null ? "not played" : `${s.note} ${s.fret ? `fret ${s.fret}` : "open"}`));
  return (
    `<figure class="refShape" data-key="${chromaOf(root)}"><figcaption>` +
    `${numeral && `<span class="refNumeral">${esc(numeral)}</span>`}${esc(symbol)}</figcaption>` +
    `${chordDiagramSvg(strings, `${symbol}: ${spoken.join(", ")}`)}</figure>`
  );
}

/** The chord types on each degree of a major key; a natural minor key has the same from its third degree on */
const MAJOR_TYPES = {
  triads: ["M", "m", "m", "M", "M", "m", "dim"],
  sevenths: ["maj7", "m7", "m7", "maj7", "7", "m7", "m7b5"],
};
/** The relative minor's tonic is the major key's sixth degree */
const minorTypes = (types: readonly string[]) => [...types.slice(5), ...types.slice(0, 5)];

/** A key's diatonic triads and seventh chords, each with its numeral. Keys are "C" (major) and "Am" (minor). */
export function chordsInKey(key: string) {
  const minor = key.endsWith("m");
  const scale = minor ? Key.minorKey(key.slice(0, -1)).natural.scale : Key.majorKey(key).scale;
  const chords = (size: "triads" | "sevenths") => {
    const types = minor ? minorTypes(MAJOR_TYPES[size]) : MAJOR_TYPES[size];
    const numerals = DIATONIC_NUMERALS[minor ? "minor" : "major"][size];
    return scale.map((root, i) => ({ root, type: types[i], numeral: numerals[i] }));
  };
  return { triads: chords("triads"), sevenths: chords("sevenths") };
}

function keyShapes(instrument: ChordInstrument, key: string): string {
  const { triads, sevenths } = chordsInKey(key);
  const row = (chords: typeof triads) =>
    `<div class="refShapes">${chords.map(c => figure(instrument, c.type, c.root, c.numeral)).join("")}</div>`;
  return `<h3>Triads</h3>${row(triads)}<h3>Seventh chords</h3>${row(sevenths)}`;
}

const FIRST_KEY = "C";
const keyPicker = () => {
  const options = (keys: readonly string[], suffix: string, name: string) =>
    `<optgroup label="${name} keys">` +
    keys.map(k => `<option value="${esc(k + suffix)}">${esc(prettyAcc(k))} ${name.toLowerCase()}</option>`).join("") +
    `</optgroup>`;
  return (
    `<label class="pick refKeyPick">Key <select data-fill>` +
    `${options(MAJOR_KEYS, "", "Major")}${options(MINOR_KEYS, "m", "Minor")}</select></label>`
  );
};

/** "C♯ / D♭" where the chord types spell a root differently */
const rootName = (pc: number) => [...new Set([ROOT_MAJOR[pc], ROOT_MINOR[pc]])].map(prettyAcc).join(" / ");
const rootPicker = () =>
  `<label class="pick refKeyPick">Root <select data-key-pick><option value="">All roots</option>` +
  ROOT_MAJOR.map((_, pc) => `<option value="${pc}">${esc(rootName(pc))}</option>`).join("") +
  `</select></label>`;

/** A chord type on all twelve roots */
export interface TypeGroup {
  type: string;
  title: string;
  note?: string;
}

const typeGroup = (instrument: ChordInstrument, { type, title, note }: TypeGroup) =>
  `<div class="refShapeGroup"><h3>${esc(title)}</h3>${note ? `<p>${esc(note)}</p>` : ""}<div class="refShapes">` +
  `${instrument.shapes[type].map((_, pc) => figure(instrument, type, usualRoot(type, pc))).join("")}</div></div>`;

/** @param groups the chord types, in the order shown
 *  @param reading the last section, on reading the diagrams, as HTML */
export function chordShapesPage(
  page: Pick<ReferencePage, "id" | "title" | "intro">,
  instrument: ChordInstrument,
  groups: readonly TypeGroup[],
  reading: string,
): ReferencePage {
  return {
    ...page,
    detail: key => keyShapes(instrument, key),
    sections: [
      {
        id: "in-key",
        title: "Chords in a key",
        html: `
<p>The diatonic chords of a key: the chords built from its scale, one on each degree. Minor keys use the natural minor scale. Music in minor often plays the fifth chord as a major triad or a dominant seventh instead.</p>
${keyPicker()}
<div data-filled>${keyShapes(instrument, FIRST_KEY)}</div>`,
      },
      {
        id: "by-type",
        title: "By chord type",
        html: `
<p>Each type of chord on all twelve roots. Pick a root to see only its chords.</p>
${rootPicker()}
${groups.map(g => typeGroup(instrument, g)).join("")}`,
      },
      { id: "reading", title: "Reading the diagrams", html: reading },
    ],
  };
}
