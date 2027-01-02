// The user's settings, one table entry each: how it's checked, and where and how it's saved. Loading, saving and
// "did it change?" are all worked out from the table, so a new setting is a field in `Settings` and an entry here.
import { DEFAULT_CHORD_TYPES, sanitizeChordKey, sanitizeChordTypes } from "../exercises/chordPractice";
import { PROMPT_STYLES, type PromptStyle } from "../exercises/chordPrompt";
import { sanitizeChordEarOptions, type ChordEarOptions } from "../exercises/chordEar";
import { sanitizeEarOptions, type EarOptions } from "../exercises/earTraining";
import { sanitizeReadingOptions, type ReadingOptions } from "../exercises/sightReading";
import { sanitizeExerciseOptions, type ExerciseOptions } from "../exercises/prescriptive";
import { sanitizeRoutineOptions, type RoutineOptions } from "../exercises/routines";
import { isKeyValue, type KeyContext } from "../theory";
import { sanitizeProgressionEarOptions, type ProgressionEarOptions } from "../exercises/progressionEar";
import { sanitizeIntervalEarOptions, type IntervalEarOptions } from "../exercises/intervalEar";
import { sanitizeKeySigOptions, type KeySigOptions } from "../exercises/keySignatures";
import { sanitizeCircleQuizOptions, type CircleQuizOptions } from "../exercises/circleQuiz";
import { sanitizeSongs, type Song } from "../exercises/songs";
import { sanitizeVoicing } from "../exercises/voicings";
import { sanitizeTunerOptions, type TunerOptions } from "../tuner/tunings";

export const MODES = [
  "free",
  "reading",
  "chords",
  "progressions",
  "songs",
  "scales",
  "diatonic",
  "fiveFinger",
  "arpeggios",
  "brokenChords",
  "routines",
  "ear",
  "theory",
] as const;
export type ModeId = (typeof MODES)[number];

/** Ear training's types, each a drill of its own within the one Ear training mode */
export const EAR_KINDS = ["degrees", "melodies", "intervals", "chords", "progressions"] as const;
export type EarKind = (typeof EAR_KINDS)[number];
/** The theory quiz's quizzes, each a view of its own within the one Theory quiz mode */
export const THEORY_KINDS = ["keySignatures", "circle"] as const;
export type TheoryKind = (typeof THEORY_KINDS)[number];
/** The mode ids the types had when each was a mode of its own, by type */
const OLD_EAR_MODES: Readonly<Record<string, EarKind>> = {
  ear: "degrees",
  earMelody: "melodies",
  earIntervals: "intervals",
  earChords: "chords",
  earProgressions: "progressions",
};

export interface Settings {
  /** Header key selector value, e.g. "C:major", or "" for none. Free play only; exercises never use it. */
  readonly keyValue: string;
  /** Built from `keyValue`; not saved */
  readonly key: KeyContext | null;
  /** Whether pedal-held notes count toward the chord */
  readonly includeSustained: boolean;
  /** Active mode: free play or an exercise */
  readonly mode: ModeId;
  /** Chord template ids that chord practice may ask for */
  readonly chordTypes: readonly string[];
  /** Chord and progression practice (and chord steps in exercises): chord names or Roman numerals */
  readonly promptStyle: PromptStyle;
  /** Chord practice asks for a specific inversion */
  readonly inversions: boolean;
  /** Chord practice, Stay close: each chord's top note within a whole step of the last one's */
  readonly stayClose: boolean;
  /** Chord practice's key: "none", "random" or a key value (see CHORD_KEYS) */
  readonly chordKey: string;
  /** Chord practice's voicing: "any" or a jazz voicing's id (see VOICINGS) */
  readonly chordVoicing: string;
  /** Options shared by the prescriptive exercises (scales, diatonic chords), also the base for routine items */
  readonly exercise: ExerciseOptions;
  /** Which routine, and which way round the circle of fifths */
  readonly routine: RoutineOptions;
  /** Ear training (both modes): the tonic (or random), which scale degrees it asks for, and the melody length */
  readonly ear: EarOptions;
  /** Ear training, chord qualities: which chord types it plays, inversions, and broken before together */
  readonly earChords: ChordEarOptions;
  /** Ear training, progressions: the key (or random), chords per progression and the ladder level */
  readonly earProgressions: ProgressionEarOptions;
  /** Which ear training drill the Ear training mode runs */
  readonly earKind: EarKind;
  /** Ear training, intervals: the intervals (or the ladder level), how they're played, and the sound */
  readonly earIntervals: IntervalEarOptions;
  /** Sight reading (mode "reading"): how many notes, which staff, which key (or random) */
  readonly reading: ReadingOptions;
  /** Theory quiz, key signatures: major keys, minor or both, and up to how many sharps or flats */
  readonly keySig: KeySigOptions;
  /** Which quiz the Theory quiz mode runs */
  readonly theoryKind: TheoryKind;
  /** Theory quiz, circle of fifths: the major or minor ring, and which questions */
  readonly circleQuiz: CircleQuizOptions;
  /** How long the player's notes take to arrive after they hear the click (ms): taken off note times when timing */
  readonly latencyMs: number;
  /** The latency has been dealt with: calibrated, set by hand, or calibration declined. Until it is, starting the
   *  metronome opens the calibration. */
  readonly latencyCalibrated: boolean;
  /** Play what comes in on the sampled grand piano (src/audio/piano.ts); off, the player hears their own instrument */
  readonly pianoSound: boolean;
  /** Song practice: the player's own chord progressions, in the order they were added */
  readonly songs: readonly Song[];
  /** The id of the song picked; the first song when it's not one of them (see currentSong) */
  readonly songId: string;
  /** The Tuner page: the tuning, and the pitch of A4 */
  readonly tuner: TunerOptions;
}

/** The settings in the table: all but the key context, which is built from `keyValue` */
export type SettingName = Exclude<keyof Settings, "key">;

/** Settings as saved between sessions; anything missing or invalid falls back to its default. */
export type SavedSettings = { [K in SettingName]?: unknown };

export interface SettingSpec<T> {
  /** Where it's kept in localStorage; left out for a setting that isn't saved there */
  readonly storage?: {
    readonly key: string;
    /** As is (string settings), as JSON, or as "1"/"0" */
    readonly format: "string" | "json" | "flag";
    /** Keys an earlier version saved it under, read in turn while nothing is found */
    readonly legacy?: readonly string[];
  };
  /** The setting from what was saved (or asked for): its default when that's missing or invalid. When loading, it
   *  also gets all the saved settings, for the odd one that depends on another. */
  sanitize(saved: unknown, all?: SavedSettings): T;
}

export const LATENCY_RANGE = { min: -200, max: 300 } as const;
export const sanitizeLatency = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(LATENCY_RANGE.max, Math.max(LATENCY_RANGE.min, Math.round(v)))
    : 0;

const oneOf = <T>(values: readonly T[], v: unknown, fallback: T): T => (values.includes(v as T) ? (v as T) : fallback);
const saved = (key: string, format: "string" | "json" | "flag") => ({ key: `chordDisplay.${key}`, format });

export const SETTINGS: { readonly [K in SettingName]: SettingSpec<Settings[K]> } = {
  keyValue: { storage: saved("key", "string"), sanitize: v => (typeof v === "string" && isKeyValue(v) ? v : "") },
  // Not in localStorage: it comes from the footer checkbox, which the browser restores itself
  includeSustained: { sanitize: v => (typeof v === "boolean" ? v : true) },
  // Sight reading's mode id was "notes" (from the note practice it replaced), so a saved "notes" opens it
  // Sight reading's mode id was "notes"; scales with both hands were a mode of their own, now a scale option
  mode: {
    storage: saved("mode", "string"),
    // Old ids: sight reading was "notes"; scales with both hands and chromatic scales, and each type of ear training,
    // were modes of their own
    sanitize: v =>
      oneOf(
        MODES,
        v === "notes"
          ? "reading"
          : v === "handsTogether" || v === "chromatic"
            ? "scales"
            : typeof v === "string" && v in OLD_EAR_MODES
              ? "ear"
              : v,
        "free",
      ),
  },
  chordTypes: {
    storage: saved("chordTypes", "json"),
    sanitize: v => sanitizeChordTypes(Array.isArray(v) ? v : DEFAULT_CHORD_TYPES),
  },
  promptStyle: { storage: saved("promptStyle", "string"), sanitize: v => oneOf(PROMPT_STYLES, v, "names") },
  inversions: { storage: saved("inversions", "flag"), sanitize: v => v === true },
  stayClose: { storage: saved("stayClose", "flag"), sanitize: v => v === true },
  chordKey: { storage: saved("chordKey", "string"), sanitize: sanitizeChordKey },
  chordVoicing: { storage: saved("chordVoicing", "string"), sanitize: sanitizeVoicing },
  exercise: {
    // Scale options saved by an earlier version ({key, minorForm, octaves}) are read if there are no exercise options
    storage: { ...saved("exercise", "json"), legacy: ["chordDisplay.scale"] },
    sanitize: sanitizeExerciseOptions,
  },
  routine: { storage: saved("routine", "json"), sanitize: sanitizeRoutineOptions },
  ear: { storage: saved("ear", "json"), sanitize: sanitizeEarOptions },
  earChords: { storage: saved("earChords", "json"), sanitize: sanitizeChordEarOptions },
  earProgressions: { storage: saved("earProgressions", "json"), sanitize: sanitizeProgressionEarOptions },
  earIntervals: { storage: saved("earIntervals", "json"), sanitize: sanitizeIntervalEarOptions },
  earKind: {
    storage: saved("earKind", "string"),
    // Saved before there was one Ear training mode: the type the saved mode was
    sanitize: (v, all) =>
      oneOf(EAR_KINDS, v, typeof all?.mode === "string" ? (OLD_EAR_MODES[all.mode] ?? "degrees") : "degrees"),
  },
  reading: { storage: saved("reading", "json"), sanitize: sanitizeReadingOptions },
  keySig: { storage: saved("keySig", "json"), sanitize: sanitizeKeySigOptions },
  theoryKind: { storage: saved("theoryKind", "string"), sanitize: v => oneOf(THEORY_KINDS, v, "keySignatures") },
  circleQuiz: { storage: saved("circleQuiz", "json"), sanitize: sanitizeCircleQuizOptions },
  latencyMs: { storage: saved("latency", "json"), sanitize: sanitizeLatency },
  latencyCalibrated: {
    storage: saved("latencyCalibrated", "json"),
    // A latency saved before this flag existed was calibrated or typed in, unless it's the default 0
    sanitize: (v, all) => v === true || sanitizeLatency(all?.latencyMs) !== 0,
  },
  pianoSound: { storage: saved("pianoSound", "flag"), sanitize: v => v === true },
  songs: { storage: saved("songs", "json"), sanitize: sanitizeSongs },
  songId: { storage: saved("songId", "string"), sanitize: v => (typeof v === "string" ? v : "") },
  tuner: { storage: saved("tuner", "json"), sanitize: sanitizeTunerOptions },
};

export const SETTING_NAMES = Object.keys(SETTINGS) as SettingName[];

/** Every setting from what was saved (each checked, missing ones at their defaults), except the key context */
export function sanitizeSettings(saved: SavedSettings): Omit<Settings, "key"> {
  const out: Record<string, unknown> = {};
  for (const name of SETTING_NAMES) out[name] = (SETTINGS[name] as SettingSpec<unknown>).sanitize(saved[name], saved);
  return out as unknown as Omit<Settings, "key">;
}

const sameItems = (a: unknown, b: unknown) =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]));

/**
 * Whether two values of a setting are the same: equal, arrays with the same items, or option objects whose fields
 * are (a field being a value or an array of values). Enough for every setting, which are at most that deep.
 */
export function sameSetting(a: unknown, b: unknown): boolean {
  if (sameItems(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) || Array.isArray(b)) return false;
  const ka = Object.keys(a),
    kb = Object.keys(b);
  return (
    ka.length === kb.length &&
    ka.every(k => k in b && sameItems((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}
