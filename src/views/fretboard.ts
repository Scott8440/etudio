// A chord shape on a fretted instrument, drawn as SVG for the reference pages: strings down, frets across, a dot where
// each finger goes. A string of markup, like the keyboard (piano.ts); nothing here listens for input.
import { esc } from "./html";

export interface FrettedString {
  /** 0 is open */
  fret: number;
  /** 1 (index) to 4 (little finger); 0 for an open string */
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
  TOP = 20, // and for the open strings' circles
  DOT = 9;

/** @param label for screen readers: what the picture shows */
export function chordDiagramSvg(strings: readonly FrettedString[], label: string): string {
  const fretted = strings.map(s => s.fret).filter(f => f > 0);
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
    .map(on => `<path class="bar" d="M${x(on[0])} ${y(strings[on[0]].fret)}H${x(on[on.length - 1])}"/>`)
    .join("");
  const marks = strings
    .map((s, i) => {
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
