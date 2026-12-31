// Reference page: scales on a guitar in standard tuning, over the whole neck and as the five positions that cover it.
// Only where each position's hand sits is data; the notes are worked out from the tuner's tuning and the scale's
// formula. tests/guitarScales.test.ts checks the positions.
import { Note } from "tonal";
import { scaleFormula, scaleNotes } from "../theory/scaleFormula";
import { chromaOf, FLAT, prettyAcc, ROOT_MAJOR, ROOT_MINOR, SHARP } from "../theory/spelling";
import { stringMidi, tuningById } from "../tuner/tunings";
import { neckSvg, type NeckNote } from "../views/fretboard";
import { esc } from "../views/html";
import type { ReferencePage } from "./pages";
import { scaleTitle } from "./scaleFigures";

/** The open chord each position's shape comes from */
export type Shape = "C" | "A" | "G" | "E" | "D";
/** The positions in order up the neck, from the one that starts on the low E string's root */
const UP_THE_NECK: readonly Shape[] = ["E", "D", "C", "A", "G"];
/** The fret each position's hand starts at, counted from the root's fret on the low E string */
type Starts = Readonly<Record<Shape, number>>;

const MAJOR: Starts = { E: -1, D: 1, C: 4, A: 6, G: 8 };
const MINOR: Starts = { E: -1, D: 2, C: 4, A: 7, G: 9 };

interface GuitarScale {
  id: string;
  /** Tonal's name for the scale */
  type: string;
  /** As written after the root: "A minor pentatonic" */
  name: string;
  /** The seven-note scale whose spelling decides the root's name (G♯ minor rather than A♭ minor) */
  spelledAs: string;
  /** The tonic triad, which the position's shape holds; a diminished one has no open shape to name it after */
  chord: "major" | "minor" | "diminished";
  starts: Starts;
}

const scale = (
  name: string,
  chord: GuitarScale["chord"],
  starts: Starts,
  options: { type?: string; spelledAs?: string } = {},
): GuitarScale => {
  const type = options.type ?? name.toLowerCase();
  const id = name.toLowerCase().replaceAll(" ", "-");
  return { id, type, name, spelledAs: options.spelledAs ?? type, chord, starts };
};

export const GUITAR_SCALES: readonly { group: string; scales: readonly GuitarScale[] }[] = [
  {
    group: "Major and minor",
    scales: [
      scale("major", "major", MAJOR),
      scale("natural minor", "minor", MINOR, { type: "minor" }),
      scale("harmonic minor", "minor", MINOR, { spelledAs: "minor" }),
      scale("melodic minor", "minor", MINOR, { spelledAs: "minor" }),
    ],
  },
  {
    group: "Pentatonic and blues",
    scales: [
      scale("major pentatonic", "major", MAJOR, { spelledAs: "major" }),
      scale("minor pentatonic", "minor", MINOR, { spelledAs: "minor" }),
      scale("blues", "minor", MINOR, { type: "minor blues", spelledAs: "minor" }),
    ],
  },
  {
    // Each mode's hand positions are its parent major scale's, so they shift a fret from the major or minor ones
    group: "Modes",
    scales: [
      scale("Dorian", "minor", { ...MINOR, A: 6 }),
      scale("Phrygian", "minor", { ...MINOR, E: 0 }),
      scale("Lydian", "major", { ...MAJOR, C: 3 }),
      scale("Mixolydian", "major", { ...MAJOR, G: 9 }),
      scale("Locrian", "diminished", { E: 0, D: 2, C: 5, A: 7, G: 9 }),
    ],
  },
];
const ALL = GUITAR_SCALES.flatMap(g => g.scales);

const OPEN = tuningById("guitar").strings;
const OPEN_MIDI = OPEN.map(stringMidi);
/** The last fret shown: far enough for every position in every key */
export const LAST_FRET = 15;
/** Frets a position spans at most. Five on each string reach the next string's first note, so no note is missed. */
const REACH = 5;

/** The root on pitch class `pc` whose scale has the fewest accidentals */
function rootFor(s: GuitarScale, pc: number): string {
  const accidentals = (root: string) =>
    scaleFormula(s.spelledAs, `${root}4`, { octave: false })
      .map(t => Note.accidentals(Note.transpose(root, t.interval)).length)
      .reduce((a, b) => a + b, 0);
  const usual = (s.chord === "major" ? ROOT_MAJOR : ROOT_MINOR)[pc];
  const others = [SHARP[pc], FLAT[pc]];
  return others.reduce((best, r) => (accidentals(r) < accidentals(best) ? r : best), usual);
}

export interface ScaleNote {
  string: number;
  fret: number;
  note: string;
  degree: string;
  root: boolean;
}

export interface Position {
  shape: Shape;
  /** Lowest and highest fret played */
  low: number;
  high: number;
  notes: readonly ScaleNote[];
}

/** A scale on the neck, by its id and its root's pitch class: every note up to the last fret, and the five positions,
 *  the one that starts on the low E string's root first (for practice: the user's request) */
export function guitarScale(id: string, pc: number) {
  const s = ALL.find(x => x.id === id);
  if (!s) throw new Error(`Unknown guitar scale: ${id}`);
  const root = rootFor(s, pc);
  const tones = scaleFormula(s.type, `${root}4`, { octave: false });
  const at = (string: number, fret: number): ScaleNote[] => {
    const tone = tones.find(t => (OPEN_MIDI[string] + fret - t.midi) % 12 === 0);
    return tone ? [{ string, fret, note: tone.note, degree: tone.degree, root: tone === tones[0] }] : [];
  };
  const between = (from: number, to: number) =>
    OPEN.flatMap((_, string) => Array.from({ length: to - from + 1 }, (_, i) => at(string, from + i)).flat());

  const rootFret = (pc - chromaOf("E") + 12) % 12;
  const positions = UP_THE_NECK.map((shape): Position => {
    if (shape === "E") {
      // The one to start from: its lowest note is the root on the low E string, so the notes under that are left out
      const start = Math.max(0, rootFret + s.starts.E);
      const notes = withoutRepeat(between(start, start + REACH - 1)).filter(n => n.string > 0 || n.fret >= rootFret);
      const [low, high] = span(notes);
      return { shape, low, high, notes };
    }
    // Worked out an octave up, clear of the nut, then brought down as far as its lowest note allows
    const start = rootFret + s.starts[shape] + 12;
    const notes = withoutRepeat(between(start, start + REACH - 1));
    const [low, high] = span(notes);
    const down = Math.floor(low / 12) * 12;
    return { shape, low: low - down, high: high - down, notes: notes.map(n => ({ ...n, fret: n.fret - down })) };
  });
  return {
    title: scaleTitle(root, s.name),
    chord: s.chord,
    tones,
    notes: between(0, LAST_FRET),
    positions,
  };
}

const span = (notes: readonly ScaleNote[]) => {
  const frets = notes.map(n => n.fret);
  return [Math.min(...frets), Math.max(...frets)];
};

/** The G and B strings are a fret closer than the others, so one pitch can fall on both: keeps the one that leaves the
 *  position narrower, else the B string's */
function withoutRepeat(notes: readonly ScaleNote[]): readonly ScaleNote[] {
  const pitch = (n: ScaleNote) => OPEN_MIDI[n.string] + n.fret;
  for (const lower of notes) {
    const upper = notes.find(n => n.string > lower.string && pitch(n) === pitch(lower));
    if (!upper) continue;
    const width = (dropped: ScaleNote) => {
      const [low, high] = span(notes.filter(n => n !== dropped));
      return high - low;
    };
    const drop = width(upper) < width(lower) ? upper : lower;
    return notes.filter(n => n !== drop);
  }
  return notes;
}

/** What the dots say */
type Labels = "notes" | "degrees";

function diagram(title: string, notes: readonly ScaleNote[], from: number, to: number, labels: Labels): string {
  const strings = OPEN.map(s => Note.pitchClass(s));
  const spoken = strings.map((name, i) => {
    const frets = notes.filter(n => n.string === i).map(n => n.fret || "open");
    return `${name} string ${frets.join(" ")}`;
  });
  return neckSvg({
    strings,
    from,
    to,
    notes: notes.map((n): NeckNote => ({
      string: n.string,
      fret: n.fret,
      label: labels === "degrees" ? n.degree : n.note,
      root: n.root,
    })),
    label: `${title}: ${spoken.join(", ")}`,
  });
}

/** The diagrams for the pickers' choice: "0 major notes" is C major with its notes named */
function scaleDiagrams(choice: string): string {
  const [pc, id, labels] = choice.split(" ") as [string, string, Labels];
  const { title, chord, tones, notes, positions } = guitarScale(id, Number(pc));
  const position = (p: Position) => {
    const frets = `Frets ${p.low}–${p.high}`;
    const shape = chord === "diminished" ? "" : ` · ${p.shape}${chord === "minor" ? "m" : ""} shape`;
    return (
      `<figure class="refFigure">${diagram(`${title}, ${frets}`, p.notes, p.low, p.high, labels)}` +
      `<figcaption><b>${esc(frets)}</b>${esc(shape)}</figcaption></figure>`
    );
  };
  return (
    `<h3>${esc(title)}: the whole neck</h3>` +
    `<p>Notes: ${esc(scaleNotes(tones))}. Degrees: ${esc(tones.map(t => t.degree).join(" "))}.</p>` +
    `<div class="refNeck">${diagram(title, notes, 0, LAST_FRET, labels)}</div>` +
    `<h3>Five positions</h3><div class="refFigures">${positions.map(position).join("")}</div>`
  );
}

/** "C♯ / D♭": a scale takes whichever spells it more simply */
const rootName = (pc: number) => [...new Set([SHARP[pc], FLAT[pc]])].map(prettyAcc).join(" / ");
const pickers = () => {
  const pick = (name: string, options: string) =>
    `<label class="pick refKeyPick">${name} <select data-fill>${options}</select></label>`;
  const option = (value: string | number, name: string) => `<option value="${value}">${esc(name)}</option>`;
  const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
  return (
    `<div class="refPicks">` +
    pick("Root", ROOT_MAJOR.map((_, pc) => option(pc, rootName(pc))).join("")) +
    pick(
      "Scale",
      GUITAR_SCALES.map(
        g =>
          `<optgroup label="${esc(g.group)}">${g.scales.map(s => option(s.id, capital(s.name))).join("")}</optgroup>`,
      ).join(""),
    ) +
    pick("Show", option("notes", "Note names") + option("degrees", "Degrees")) +
    `</div>`
  );
};

/** What the pickers say when the page opens (each one's first option) */
const FIRST = "0 major notes";

export const GUITAR_SCALES_PAGE: ReferencePage = {
  id: "guitar-scales",
  title: "Guitar scales",
  intro: `<p>Scale patterns for a guitar in standard tuning, E A D G B E.</p>`,
  detail: scaleDiagrams,
  sections: [
    {
      id: "patterns",
      title: "Scale patterns",
      html: `
${pickers()}
<div data-filled>${scaleDiagrams(FIRST)}</div>`,
    },
    {
      id: "positions",
      title: "Using the positions",
      html: `
<p>A position is the part of a scale the hand can reach without moving along the neck. Each one runs from the low E string to the high E string with no notes skipped. The five overlap, and together they cover the neck.</p>
<p>The first position starts on the root, as the lowest note on the low E string. The others follow in order up the neck. One that would lie past the 12th fret is shown 12 frets lower, where the notes are the same an octave down.</p>
<ul>
<li>Give each finger its own fret. Where a position spans five frets, the index or little finger stretches one fret.</li>
<li>To practise the first position, go up from its lowest note to its highest and back down. The other positions have notes below their lowest root: start on that root, go up to the highest note, down to the lowest, and back to the root.</li>
<li>To move between two positions, slide along one string to a note they share or to the next note of the scale.</li>
<li>To change key, move the whole pattern. Two frets higher is a whole step higher. Patterns with open strings move too, with a finger in place of the nut.</li>
</ul>
<p>Each position is named after the open chord whose shape it contains: C, A, G, E or D. This is often called the CAGED system. The scale's tonic chord can be played inside the position in that shape. Locrian has a diminished tonic chord, which has no such open shape, so its positions have no names.</p>`,
    },
    {
      id: "reading",
      title: "Reading the diagrams",
      html: `
<p>The diagrams lie the same way as tablature: the low E string at the bottom, the high E string at the top, and the nut to the left.</p>
<ul>
<li>The numbers underneath are frets. The thick line is the nut, and notes to its left are open strings.</li>
<li>The root is in yellow, everywhere it appears.</li>
<li>The grey dots are the inlays found on most guitars, at frets 3, 5, 7, 9, 12 and 15.</li>
<li>Degrees are counted from the major scale: ♭3 is a half step below the major scale's third note.</li>
</ul>`,
    },
  ],
};
