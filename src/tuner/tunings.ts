// The tuner's tunings (data), and its settings: which tuning, and the pitch of A4.
import { Note } from "tonal";

export interface Tuning {
  id: string;
  instrument: "Guitar" | "Ukulele" | "Any";
  name: string;
  /** Each string's note, in the order they lie on the instrument, from the one nearest the player's chin. None:
   *  chromatic, the nearest note of any kind. */
  strings: readonly string[];
}

export const TUNINGS: readonly Tuning[] = [
  { id: "guitar", instrument: "Guitar", name: "standard", strings: ["E2", "A2", "D3", "G3", "B3", "E4"] },
  { id: "halfDown", instrument: "Guitar", name: "half step down", strings: ["Eb2", "Ab2", "Db3", "Gb3", "Bb3", "Eb4"] },
  { id: "dropD", instrument: "Guitar", name: "drop D", strings: ["D2", "A2", "D3", "G3", "B3", "E4"] },
  { id: "dadgad", instrument: "Guitar", name: "DADGAD", strings: ["D2", "A2", "D3", "G3", "A3", "D4"] },
  { id: "openG", instrument: "Guitar", name: "open G", strings: ["D2", "G2", "D3", "G3", "B3", "D4"] },
  { id: "openD", instrument: "Guitar", name: "open D", strings: ["D2", "A2", "D3", "F#3", "A3", "D4"] },
  { id: "ukulele", instrument: "Ukulele", name: "standard (high G)", strings: ["G4", "C4", "E4", "A4"] },
  { id: "ukuleleLowG", instrument: "Ukulele", name: "low G", strings: ["G3", "C4", "E4", "A4"] },
  { id: "baritone", instrument: "Ukulele", name: "baritone", strings: ["D3", "G3", "B3", "E4"] },
  { id: "chromatic", instrument: "Any", name: "chromatic", strings: [] },
];

export const tuningById = (id: string): Tuning => TUNINGS.find(t => t.id === id) ?? TUNINGS[0];

/** A string's MIDI note */
export const stringMidi = (name: string): number => Note.midi(name)!;

export interface TunerOptions {
  /** A tuning's id */
  readonly tuning: string;
  /** The pitch of A4 in Hz */
  readonly a4: number;
}

export const A4_RANGE = { min: 400, max: 480 } as const;

export function sanitizeTunerOptions(v: unknown): TunerOptions {
  const { tuning, a4 } = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    tuning: typeof tuning === "string" ? tuningById(tuning).id : TUNINGS[0].id,
    a4:
      typeof a4 === "number" && Number.isFinite(a4)
        ? Math.min(A4_RANGE.max, Math.max(A4_RANGE.min, Math.round(a4)))
        : 440,
  };
}

/** A frequency as a MIDI note with a fraction: 69 is A4, 69.5 a quarter tone above */
export const hzToMidi = (hz: number, a4: number) => 69 + 12 * Math.log2(hz / a4);

/** How far below its lowest string (semitones) a tuning listens */
const SLACK = 9;
/** The lowest pitch worth listening for in a tuning; 0 when chromatic */
export const lowestHz = (strings: readonly string[], a4: number) =>
  strings.length ? a4 * 2 ** ((Math.min(...strings.map(stringMidi)) - SLACK - 69) / 12) : 0;
