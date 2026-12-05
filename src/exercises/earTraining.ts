// Ear training. Scale degrees: a drone sounds the tonic, the app plays one note over it, and the player finds that
// note on the keyboard (any octave). Melodies: the root, then a few notes in the key, played back in order at the
// same pitch. Both
// share the options: which degrees can come up (starting with just 1 and 5) and the tonic.
// Pure data and functions; the mode in src/modes/earTraining.ts drives it and makes the sound. Answers are judged
// by reduceNotePractice (src/exercises/notePractice.ts).
import { requireKey, chromaOf, KEY_MAJORS } from "../theory";
import { answeredRight, answeredWrong, movedOn, type Judged, type MoveOn } from "./judging";
import { pickKey, PROMPTS_PER_KEY } from "./keyRotation";
import type { Ladder } from "./ladders";
import type { NotePracticeAction, NotePracticeState, NotePrompt } from "./notePractice";
import { pick, randomInt, type Rng } from "./random";

export { PROMPTS_PER_KEY };

/** The degrees of the major scale that can be asked for, in the filter's order. Ids are what's saved. */
export const EAR_DEGREES: readonly { id: string; label: string; semitones: number }[] = [
  { id: "1", label: "1", semitones: 0 },
  { id: "2", label: "2", semitones: 2 },
  { id: "3", label: "3", semitones: 4 },
  { id: "4", label: "4", semitones: 5 },
  { id: "5", label: "5", semitones: 7 },
  { id: "6", label: "6", semitones: 9 },
  { id: "7", label: "7", semitones: 11 },
];
export const DEFAULT_EAR_DEGREES: readonly string[] = ["1", "5"];

/** Every semitone above the tonic as a degree, for naming any note played against the drone */
const DEGREE_NAMES = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"];
export const degreeName = (semitones: number) => DEGREE_NAMES[((semitones % 12) + 12) % 12];

/** The note a degree ("5") names above a tonic note, or null if it isn't one of EAR_DEGREES */
export function degreeNote(tonic: number, degree: string): number | null {
  const d = EAR_DEGREES.find(x => x.id === degree);
  return d ? tonic + d.semitones : null;
}

/** The degrees on offer as notes above a tonic note, in scale order, for answering by tapping; with `octave` (melodies,
 *  which can go up to the root an octave higher) the high root too, as "8" */
export function degreeButtons(
  tonic: number,
  degrees: readonly string[],
  octave: boolean,
): { label: string; note: number }[] {
  const out = EAR_DEGREES.filter(d => degrees.includes(d.id)).map(d => ({ label: d.label, note: tonic + d.semitones }));
  if (octave && degrees.includes("1")) out.push({ label: "8", note: tonic + 12 });
  return out;
}

/** Drone tonic: one of the major key tonics, or a random one that changes every PROMPTS_PER_KEY prompts */
export const EAR_TONICS: readonly string[] = ["random", ...KEY_MAJORS];

/** Melodies: how many notes after the root */
export const MELODY_LENGTHS: readonly number[] = [2, 3, 4, 5, 6, 8];
export const DEFAULT_MELODY_LENGTH = 3;

/** Shared by both ear-training modes; the `melody*` ones are for melodies only. `degrees` and `melodyLength` are the
 *  free choice: on a ladder its level sets them (they wait, kept, for free choice) */
export interface EarOptions {
  tonic: string;
  degrees: readonly string[];
  melodyLength: number;
  /** What melodies play on: the sampled piano (the default) or the simple tone */
  melodySound: "simple" | "piano";
  /** Scale degrees: climb DEGREE_EAR_LADDER (its level sets the degrees) */
  degreeLadder: boolean;
  /** Its level (0-based); the mode keeps it to the levels unlocked */
  degreeLevel: number;
  /** Melodies: climb MELODY_EAR_LADDER (its level sets the degrees and the length) */
  melodyLadder: boolean;
  melodyLevel: number;
}

const UP_TO_5 = ["1", "2", "3", "4", "5"],
  UP_TO_6 = [...UP_TO_5, "6"],
  ALL_DEGREES = [...UP_TO_6, "7"];

/** Scale degrees: from 1 and 5, a degree at a time, the most stable first */
export const DEGREE_EAR_LADDER: Ladder<{ degrees: readonly string[] }> = {
  id: "degreeEar.1",
  levels: [
    { name: "Degrees 1 and 5", options: { degrees: ["1", "5"] } },
    { name: "Add 3", options: { degrees: ["1", "3", "5"] } },
    { name: "Add 4", options: { degrees: ["1", "3", "4", "5"] } },
    { name: "Add 2", options: { degrees: UP_TO_5 } },
    { name: "Add 6", options: { degrees: UP_TO_6 } },
    { name: "Add 7: the whole scale", options: { degrees: ALL_DEGREES } },
  ],
};

/** Melodies: more degrees, then longer melodies; each new set of degrees starts short again */
export const MELODY_EAR_LADDER: Ladder<{ degrees: readonly string[]; length: number }> = {
  id: "melodyEar.1",
  levels: [
    { name: "Degrees 1, 3 and 5, 3 notes", options: { degrees: ["1", "3", "5"], length: 3 } },
    { name: "Degrees 1, 3 and 5, 4 notes", options: { degrees: ["1", "3", "5"], length: 4 } },
    { name: "Degrees 1 to 5, 3 notes", options: { degrees: UP_TO_5, length: 3 } },
    { name: "Degrees 1 to 5, 4 notes", options: { degrees: UP_TO_5, length: 4 } },
    { name: "Add 6, 4 notes", options: { degrees: UP_TO_6, length: 4 } },
    { name: "Whole scale, 4 notes", options: { degrees: ALL_DEGREES, length: 4 } },
    { name: "Whole scale, 5 notes", options: { degrees: ALL_DEGREES, length: 5 } },
    { name: "Whole scale, 6 notes", options: { degrees: ALL_DEGREES, length: 6 } },
    { name: "Whole scale, 8 notes", options: { degrees: ALL_DEGREES, length: 8 } },
  ],
};

/** The degrees asked for scale degrees: on the ladder, its level's; otherwise the player's own choice */
export const offeredDegrees = (o: EarOptions): readonly string[] =>
  o.degreeLadder ? (DEGREE_EAR_LADDER.levels[o.degreeLevel] ?? DEGREE_EAR_LADDER.levels[0]).options.degrees : o.degrees;

/** The degrees and length melodies use: on the ladder, its level's; otherwise the player's own choice */
export function playedMelody(o: EarOptions): { degrees: readonly string[]; length: number } {
  if (!o.melodyLadder) return { degrees: o.degrees, length: o.melodyLength };
  return (MELODY_EAR_LADDER.levels[o.melodyLevel] ?? MELODY_EAR_LADDER.levels[0]).options;
}

const sanitizeLevel = (level: unknown, levels: number) =>
  typeof level === "number" && Number.isInteger(level) ? Math.min(Math.max(level, 0), levels - 1) : 0;

/** Keeps known degrees, in scale order; falls back to the defaults if nothing is left. */
export function sanitizeEarDegrees(ids: readonly unknown[]): string[] {
  const kept = EAR_DEGREES.map(d => d.id).filter(id => ids.includes(id));
  return kept.length ? kept : [...DEFAULT_EAR_DEGREES];
}

export function sanitizeEarOptions(raw: unknown): EarOptions {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    tonic: EAR_TONICS.includes(o.tonic as string) ? (o.tonic as string) : "random",
    degrees: sanitizeEarDegrees(Array.isArray(o.degrees) ? o.degrees : DEFAULT_EAR_DEGREES),
    melodyLength: MELODY_LENGTHS.includes(o.melodyLength as number)
      ? (o.melodyLength as number)
      : DEFAULT_MELODY_LENGTH,
    melodySound: o.melodySound === "simple" ? "simple" : "piano",
    // Options saved before the ladders existed start on them (the old degrees and length are kept for free choice)
    degreeLadder: o.degreeLadder !== false,
    degreeLevel: sanitizeLevel(o.degreeLevel, DEGREE_EAR_LADDER.levels.length),
    melodyLadder: o.melodyLadder !== false,
    melodyLevel: sanitizeLevel(o.melodyLevel, MELODY_EAR_LADDER.levels.length),
  };
}

/** Picks the drone's tonic: the chosen one, or a random one (not the previous one) */
export const pickTonic = (rng: Rng, choice: string, previous?: string): string =>
  pickKey(rng, choice, KEY_MAJORS, previous);

/** MIDI note of the tonic the prompt notes are played from: F♯3 up to F4, around the middle of the keyboard */
const LOWEST_TONIC = 54;
export const tonicMidi = (tonic: string) => LOWEST_TONIC + ((((chromaOf(tonic) - LOWEST_TONIC) % 12) + 12) % 12);

/** A note-practice prompt (pitch class and its name in the key), judged the same way: any octave */
export interface EarPrompt extends NotePrompt {
  /** Key value of the drone, e.g. "Eb:major" */
  keyValue: string;
  /** Degree id, e.g. "5" */
  degree: string;
  /** The note played (MIDI) */
  note: number;
}

export type EarState = NotePracticeState<EarPrompt>;
export type EarAction = NotePracticeAction<EarPrompt>;

/** The prompt notes come from this many octaves up from `tonicMidi`, so the register gives nothing away */
export const EAR_OCTAVES = 2;

/**
 * Picks a degree to play over the drone, from the allowed ones, in one of EAR_OCTAVES octaves. Never the same note
 * twice in a row, but the same degree may come again in another octave (so 1 and 5 don't simply alternate).
 */
export function makeEarPrompt(rng: Rng, tonic: string, degrees: readonly string[], previous?: EarPrompt): EarPrompt {
  const pool = EAR_DEGREES.filter(d => degrees.includes(d.id));
  let d: (typeof pool)[number], note: number;
  do {
    d = pick(rng, pool);
    note = tonicMidi(tonic) + d.semitones + 12 * randomInt(rng, EAR_OCTAVES);
  } while (previous && note === previous.note);
  return {
    keyValue: tonic + ":major",
    degree: d.id,
    note,
    pc: note % 12,
    name: requireKey(tonic + ":major").spell[note % 12],
  };
}

/* ---------------------------------------------------------------
   Melodies: the root, then a few notes in the key within an octave; the player plays it all back in order, root
   first, at the same pitch
   --------------------------------------------------------------- */

export interface MelodyNote {
  degree: string;
  /** MIDI */
  note: number;
  pc: number;
  name: string;
}

export interface MelodyPrompt {
  keyValue: string;
  /** What to play back: the root (the tonic at `tonicMidi`, degree 1) first, then the melody */
  notes: readonly MelodyNote[];
}

/**
 * The root, then a melody of `length` notes from the allowed degrees, within the octave from the root up to the next
 * root (when degree 1 is allowed), and no note straight after itself (unless it's the only one). Never the same
 * melody twice running.
 */
export function makeMelodyPrompt(
  rng: Rng,
  tonic: string,
  degrees: readonly string[],
  length: number,
  previous?: MelodyPrompt,
): MelodyPrompt {
  const key = requireKey(tonic + ":major");
  const root = tonicMidi(tonic);
  const pool = EAR_DEGREES.filter(d => degrees.includes(d.id)).map(d => ({ degree: d.id, note: root + d.semitones }));
  if (degrees.includes("1")) pool.push({ degree: "1", note: root + 12 });
  const note = (degree: string, midi: number): MelodyNote => ({
    degree,
    note: midi,
    pc: midi % 12,
    name: key.spell[midi % 12],
  });
  for (let tries = 0; ; tries++) {
    const notes: MelodyNote[] = [note("1", root)];
    for (let i = 0; i < length; i++) {
      const last = notes[notes.length - 1].note;
      const fresh = pool.filter(c => c.note !== last);
      const c = pick(rng, fresh.length ? fresh : pool);
      notes.push(note(c.degree, c.note));
    }
    const same =
      previous &&
      previous.keyValue === tonic + ":major" &&
      previous.notes.length === notes.length &&
      previous.notes.every((n, i) => n.note === notes[i].note);
    // With very few notes on offer a repeat may be unavoidable
    if (!same || tries > 20) return { keyValue: tonic + ":major", notes };
  }
}

/** Anything played back note by note, in order, at the exact pitch: a melody here, a line of sight reading */
export interface PlaybackPrompt {
  notes: readonly { note: number }[];
}

export interface MelodyState<P extends PlaybackPrompt = MelodyPrompt> extends Judged<P> {
  /** How many notes have been played back so far */
  index: number;
  /** The last note played (MIDI) */
  played: number | null;
}

export type MelodyAction<P extends PlaybackPrompt = MelodyPrompt> = { type: "play"; note: number } | MoveOn<P>;

export function initialMelody<P extends PlaybackPrompt>(prompt: P): MelodyState<P> {
  return { prompt, index: 0, status: "waiting", played: null, missed: false, answered: 0, firstTry: 0 };
}

export function reduceMelody<P extends PlaybackPrompt>(s: MelodyState<P>, a: MelodyAction<P>): MelodyState<P> {
  if (a.type !== "play") return movedOn(s, a, { index: 0, played: null });
  if (s.status === "correct") return s; // done; ignore notes until the next melody
  // The exact note, octave included: the melody's shape is part of it
  if (a.note !== s.prompt.notes[s.index].note) return answeredWrong(s, { played: a.note });
  const index = s.index + 1;
  if (index < s.prompt.notes.length) return { ...s, index, status: "waiting", played: a.note };
  return answeredRight(s, { index, played: a.note });
}
