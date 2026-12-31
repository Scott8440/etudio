// A chord shape on a fretted instrument, drawn as SVG for the reference pages: strings down, frets across, a dot where
// each finger goes. A string of markup, like the keyboard (piano.ts); nothing here listens for input.
import { esc } from "./html";

export interface FrettedString {
  /** 0 is open, null not played */
  fret: number | null;
  /** 1 (index) to 4 (little finger); 0 for a string not fretted */
  finger: number;
  /** Under the string, e.g. "E♭" */
  note: string;
  /** Drawn in the accent colour */
  root: boolean;
}

/** Frets a diagram has room for */
export const FRETS_SHOWN = 4;
const STRING_GAP = 22,
  FRET_GAP = 24,
  LEFT = 26, // room for the fret number
  TOP = 20, // and for the circles and crosses over the strings
  DOT = 9;

/** @param label for screen readers: what the picture shows */
export function chordDiagramSvg(strings: readonly FrettedString[], label: string): string {
  const fretted = strings.flatMap(s => s.fret || []);
  // From the nut if it fits, else from the lowest fret played, with its number beside it
  const first = Math.max(0, ...fretted) <= FRETS_SHOWN ? 1 : Math.min(...fretted);
  const x = (string: number) => LEFT + string * STRING_GAP;
  const y = (fret: number) => TOP + (fret - first + 0.5) * FRET_GAP;
  const right = x(strings.length - 1),
    bottom = TOP + FRETS_SHOWN * FRET_GAP;
  const width = right + LEFT,
    height = bottom + 22;

  const lines =
    strings.map((_, i) => `<path d="M${x(i)} ${TOP}V${bottom}"/>`).join("") +
    Array.from({ length: FRETS_SHOWN + 1 }, (_, i) => `<path d="M${LEFT} ${TOP + i * FRET_GAP}H${right}"/>`).join("");
  const top =
    first === 1
      ? `<path class="nut" d="M${LEFT - 1} ${TOP}H${right + 1}"/>`
      : `<text class="fretNumber" x="${LEFT - DOT - 6}" y="${y(first) + 4}">${first}</text>`;
  // One finger across several strings
  const bars = [1, 2, 3, 4]
    .map(finger => strings.flatMap((s, i) => (s.finger === finger ? [i] : [])))
    .filter(on => on.length > 1)
    .map(on => `<path class="bar" d="M${x(on[0])} ${y(strings[on[0]].fret!)}H${x(on[on.length - 1])}"/>`)
    .join("");
  const marks = strings
    .map((s, i) => {
      if (s.fret === null) return `<path class="muted" d="M${x(i) - 4} ${TOP - 14}l8 8m0 -8l-8 8"/>`;
      const role = s.root ? "root" : "tone";
      const mark = s.fret
        ? `<circle class="dot ${role}" cx="${x(i)}" cy="${y(s.fret)}" r="${DOT}"/>` +
          `<text class="finger" x="${x(i)}" y="${y(s.fret) + 4}">${s.finger}</text>`
        : `<circle class="open ${role}" cx="${x(i)}" cy="${TOP - 10}" r="5"/>`;
      return `${mark}<text class="note ${role}" x="${x(i)}" y="${height - 5}">${esc(s.note)}</text>`;
    })
    .join("");
  return (
    `<svg class="fretboard" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" ` +
    `aria-label="${esc(label)}"><g class="grid">${lines}</g>${top}${bars}${marks}</svg>`
  );
}

/** A note on a neck: where it's fretted and what's written in its dot */
export interface NeckNote {
  /** Index into the neck's strings */
  string: number;
  /** 0 is open */
  fret: number;
  label: string;
  /** Drawn in the accent colour */
  root: boolean;
}

export interface Neck {
  /** The open strings' names, lowest string first */
  strings: readonly string[];
  /** The frets shown; from 0, the open strings and the nut are drawn too */
  from: number;
  to: number;
  notes: readonly NeckNote[];
  /** For screen readers: what the picture shows */
  label: string;
}

/** Frets with an inlay on most guitars, up to the 15th; the 12th has two */
const INLAYS = [3, 5, 7, 9, 12, 15];
const NECK_FRET = 51,
  NECK_STRING = 28,
  NECK_LEFT = 24, // room for the strings' names
  NECK_TOP = 16,
  NECK_DOT = 12;

/** A stretch of a guitar's neck lying flat, as tablature has it: the lowest string at the bottom, the nut on the left */
export function neckSvg({ strings, from, to, notes, label }: Neck): string {
  const open = from === 0;
  const firstFret = Math.max(1, from);
  // Open strings' notes sit left of the nut
  const nut = NECK_LEFT + (open ? 2 * NECK_DOT + 8 : 0);
  const x = (fret: number) => (fret === 0 ? NECK_LEFT + NECK_DOT + 2 : nut + (fret - firstFret + 0.5) * NECK_FRET);
  const y = (string: number) => NECK_TOP + (strings.length - 1 - string) * NECK_STRING;
  const frets = to - firstFret + 1;
  const right = nut + frets * NECK_FRET,
    bottom = y(0);
  const width = right + 4,
    height = bottom + 38;
  const shown = Array.from({ length: frets }, (_, i) => firstFret + i);

  const inlays = shown
    .filter(f => INLAYS.includes(f))
    .flatMap(f => (f === 12 ? [1, 3] : [2]).map(gap => [f, gap]))
    .map(([f, gap]) => `<circle class="inlay" cx="${x(f)}" cy="${NECK_TOP + (gap + 0.5) * NECK_STRING}" r="5"/>`)
    .join("");
  const lines =
    strings.map((_, i) => `<path d="M${nut} ${y(i)}H${right}"/>`).join("") +
    Array.from({ length: frets + 1 }, (_, i) => `<path d="M${nut + i * NECK_FRET} ${NECK_TOP}V${bottom}"/>`).join("");
  const nutLine = firstFret === 1 ? `<path class="nut" d="M${nut} ${NECK_TOP - 1}V${bottom + 1}"/>` : "";
  const names = strings.map((s, i) => `<text x="9" y="${y(i) + 4}">${esc(s)}</text>`).join("");
  const numbers = shown.map(f => `<text x="${x(f)}" y="${height - 6}">${f}</text>`).join("");
  const dots = notes
    .map(
      n =>
        `<circle class="dot ${n.root ? "root" : "tone"}" cx="${x(n.fret)}" cy="${y(n.string)}" r="${NECK_DOT}"/>` +
        `<text class="finger" x="${x(n.fret)}" y="${y(n.string) + 4}">${esc(n.label)}</text>`,
    )
    .join("");
  return (
    `<svg class="fretboard neck" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" ` +
    `aria-label="${esc(label)}">${inlays}<g class="grid">${lines}</g>${nutLine}${names}${numbers}${dots}</svg>`
  );
}
