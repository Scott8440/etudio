// Song practice: the player's own chord progressions (from lead sheets, or songs they know), entered chord by chord and
// played round and round. Chord changes only: no bars or timing. Pure data and functions; the mode in
// src/modes/songPractice.ts drives it, and src/views/songEditor.ts edits the songs.
import { Interval, Note } from "tonal";
import {
  buildKey,
  chromaOf,
  isKeyValue,
  LETTERS,
  matchTemplate,
  prettyAcc,
  requireKey,
  requireTemplate,
  romanFor,
  templateById,
  type KeyContext,
} from "../theory";
import { atInversion, inversionTones } from "./inversions";
import { freshAttempt, trackAttempt, type ChordAttempt } from "./chordAttempt";
import { isChord } from "./chordMatch";
import { CHORD_PRACTICE_GROUPS } from "./chordPractice";
import type { ChordPrompt } from "./chordPrompt";

export interface SongChord {
  /** Spelled root, e.g. "Db" */
  readonly root: string;
  /** Chord template id, e.g. "maj7" */
  readonly type: string;
  /** The inversion it has to be played in: 0 = root position, 1 = the 3rd in the bass …; any when absent */
  readonly inversion?: number;
}

/** Chords in order, such as a verse. Repeats are copies: changing one leaves the others */
export type SongSection = readonly SongChord[];

export interface Song {
  /** Random UUID */
  readonly id: string;
  readonly name: string;
  /** The key its chords are written in, a key selector value ("G:major"); absent when none was chosen */
  readonly key?: string;
  /** In the order they're played; none is empty once saved */
  readonly sections: readonly SongSection[];
}

export const songChords = (s: Song): SongChord[] => s.sections.flat();

/** The roots on offer, by letter (C to B): sharp, natural and flat rows, null where the name isn't one chords use */
export const SONG_ROOT_ROWS: readonly (readonly (string | null)[])[] = [
  ["C#", "D#", null, "F#", "G#", "A#", null],
  ["C", "D", "E", "F", "G", "A", "B"],
  ["Cb", "Db", "Eb", null, "Gb", "Ab", "Bb"],
];
const ROOTS = SONG_ROOT_ROWS.flat().filter(r => r !== null);

/** The chord types on offer: chord practice's, and the other lead-sheet chords */
export const SONG_TYPE_GROUPS: typeof CHORD_PRACTICE_GROUPS = [
  ...CHORD_PRACTICE_GROUPS,
  {
    label: "Extended, altered and other",
    types: [
      "5",
      "madd9",
      "6add9",
      "m11",
      "13",
      "m13",
      "maj13",
      "9sus4",
      "7b5",
      "7#5",
      "7b9",
      "7#9",
      "7#11",
      "7b13",
    ].map(id => ({ id, label: templateById(id)!.symbol })),
  },
];

const NAME_MAX = 80;
export const CHORDS_MAX = 1000;
export const UNTITLED = "Untitled";
export const songName = (s: Song) => s.name || UNTITLED;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const isSongChord = (v: unknown): v is SongChord =>
  isObj(v) && ROOTS.includes(v.root as string) && typeof v.type === "string" && !!templateById(v.type);

/** The chord with its inversion, left out when it's any or one the chord type doesn't have (a triad's 3rd) */
export const songChord = (root: string, type: string, inversion?: unknown): SongChord =>
  Number.isInteger(inversion) && inversionTones(type)[inversion as number]
    ? { root, type, inversion: inversion as number }
    : { root, type };

/** The saved songs that can be used; ones without chords (or with a repeated id) are dropped, as are unknown chords.
 *  Songs saved before there were sections have one list of `chords`, which becomes one section */
export function sanitizeSongs(v: unknown): Song[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  return v.flatMap((s: unknown) => {
    if (!isObj(s) || typeof s.id !== "string" || !s.id || seen.has(s.id)) return [];
    let room = CHORDS_MAX;
    const sections = (Array.isArray(s.sections) ? s.sections : [s.chords])
      .map((chords: unknown) => {
        if (!Array.isArray(chords)) return [];
        const kept = chords
          .filter(isSongChord)
          .slice(0, room)
          .map(c => songChord(c.root, c.type, c.inversion));
        room -= kept.length;
        return kept;
      })
      .filter(chords => chords.length);
    if (!sections.length) return [];
    seen.add(s.id);
    const name = typeof s.name === "string" ? s.name.trim().slice(0, NAME_MAX) : "";
    const key = typeof s.key === "string" && isKeyValue(s.key) ? { key: s.key } : {};
    return [{ id: s.id, name, ...key, sections }];
  });
}

/** The song picked, or the first when it's gone; null when there are none */
export const currentSong = (songs: readonly Song[], id: string): Song | null =>
  songs.find(s => s.id === id) ?? songs[0] ?? null;

const sameChords = (a: SongSection, b: SongSection) =>
  a.length === b.length &&
  a.every((c, i) => c.root === b[i].root && c.type === b[i].type && c.inversion === b[i].inversion);

/** The songs with this one put in place of its earlier version, or added at the end; the same list if nothing changed */
export function withSong(songs: readonly Song[], song: Song): readonly Song[] {
  const i = songs.findIndex(s => s.id === song.id);
  if (i < 0) return [...songs, song];
  const was = songs[i];
  const same =
    was.name === song.name &&
    was.key === song.key &&
    was.sections.length === song.sections.length &&
    was.sections.every((chords, j) => sameChords(chords, song.sections[j]));
  return same ? songs : songs.map((s, j) => (j === i ? song : s));
}

/** The sections' letters: A, B, C … in order of appearance, a repeated section having the letter it had before. "" for
 *  one with no chords yet */
export function sectionLabels(sections: readonly SongSection[]): string[] {
  const letters = new Map<string, string>();
  return sections.map(chords => {
    if (!chords.length) return "";
    const id = JSON.stringify(chords.map(c => [c.root, c.type, c.inversion ?? null]));
    const n = letters.size;
    if (!letters.has(id)) letters.set(id, String.fromCharCode(65 + (n % 26)) + (n < 26 ? "" : Math.floor(n / 26) + 1));
    return letters.get(id)!;
  });
}

/** Section `s` cut in two, its chord `c` starting the second */
export const splitSection = (sections: readonly SongSection[], s: number, c: number): SongSection[] =>
  sections.flatMap((chords, i) => (i === s ? [chords.slice(0, c), chords.slice(c)] : [chords]));

/** Section `s` joined to the end of the one before it */
export const joinSection = (sections: readonly SongSection[], s: number): SongSection[] =>
  sections.flatMap((chords, i) => (i === s ? [] : [i === s - 1 ? [...chords, ...sections[s]] : chords]));

/** Section `from` moved to sit before the one now at `before` (the number of sections: at the end) */
export function moveSection(sections: readonly SongSection[], from: number, before: number): SongSection[] {
  const rest = sections.filter((_, i) => i !== from);
  rest.splice(before > from ? before - 1 : before, 0, sections[from]);
  return rest;
}

/** What to play for it */
export function songPrompt({ root, type, inversion }: SongChord): ChordPrompt {
  const prompt = { rootPc: chromaOf(root), root, type };
  return inversion == null ? prompt : atInversion(prompt, inversion);
}

/** A root as the key spells it, when it's one of its notes, or so far from it as written that it has no sensible degree
 *  (the key list has F# major, not Gb, but a song in it may be written in flats) */
function inKeySpelling(root: string, key: KeyContext): string {
  const pc = chromaOf(root);
  if (key.inKey.has(pc)) return key.spell[pc];
  const degree = (LETTERS.indexOf(root[0]) - LETTERS.indexOf(key.tonic[0]) + 7) % 7;
  const off = (pc - chromaOf(key.scale[degree]) + 12) % 12;
  return off === 1 || off === 11 ? root : key.spell[pc];
}

/** The key a song is played in: the one picked when it's of the song's mode (major or minor), else its own; "" if it
 *  has none */
export const playedKey = (song: Song, picked: string): string =>
  song.key && isKeyValue(picked) && picked.split(":")[1] === song.key.split(":")[1] ? picked : (song.key ?? "");

/** What to play for a song's chords in a key (see playedKey): moved there from its own, each with its Roman numeral */
export function songPrompts(song: Song, keyValue: string): ChordPrompt[] {
  if (!song.key || !keyValue) return songChords(song).map(songPrompt);
  const from = requireKey(song.key),
    to = requireKey(keyValue);
  const move = Interval.distance(from.tonic, to.tonic);
  return songChords(song).map(c => {
    const own = inKeySpelling(c.root, from);
    const t = requireTemplate(c.type);
    const tonePcs = tonesOf({ rootPc: chromaOf(own), root: own, type: c.type });
    const numeral = romanFor({ root: own, alias: t.id, type: t.symbol, tonePcs }, from);
    let root = c.root;
    if (song.key !== keyValue) {
      root = Note.transpose(own, move);
      // No chords on double sharps or flats
      if (root.length > 2) root = Note.simplify(root);
    }
    return { ...songPrompt({ ...c, root }), roman: { numeral, keyValue, filterIgnored: false } };
  });
}

export interface SongState {
  song: Song;
  /** The key it's being played in ("" when the song has none): its own, or the one it's transposed to */
  keyValue: string;
  prompts: readonly ChordPrompt[];
  /** The chords that begin a section, by index (the first one always does) */
  starts: readonly number[];
  /** The chord to play now; after the last comes the first again */
  index: number;
  tracker: ChordAttempt;
  /**
   * The last chord was just played and nothing has been let go since. Further notes of it are the rest of that chord
   * (a left hand landing after the right, a doubled root), not an attempt at the next one.
   */
  settling: boolean;
  /** Notes of the last wrong attempt at this chord, for feedback; null when there's nothing wrong */
  attempt: number[] | null;
  /** A wrong attempt was made at this chord */
  missed: boolean;
  /** The chord before this one was played (rather than skipped, or not reached yet) */
  lastPlayed: boolean;
  chordsAnswered: number;
  chordsFirstTry: number;
  /** Times through */
  passes: number;
}

export type SongAction =
  /** The keys currently held changed (MIDI numbers, low to high) */
  { type: "held"; notes: number[] } | { type: "skip" } | { type: "restart" };

export const initialSong = (song: Song, held: number[] = [], keyValue: string = song.key ?? ""): SongState => ({
  song,
  keyValue,
  prompts: songPrompts(song, keyValue),
  starts: song.sections.map((_, i) => song.sections.slice(0, i).flat().length),
  index: 0,
  tracker: freshAttempt(held),
  settling: false,
  attempt: null,
  missed: false,
  lastPlayed: false,
  chordsAnswered: 0,
  chordsFirstTry: 0,
  passes: 0,
});

/** On to the next chord, round to the first after the last */
function advance(s: SongState): SongState {
  const index = (s.index + 1) % s.prompts.length;
  return { ...s, index, passes: s.passes + (index ? 0 : 1), attempt: null, missed: false };
}

const tonesOf = (p: ChordPrompt) => {
  const m = matchTemplate([], p.rootPc, p.type);
  return [...m.missing, ...m.omitted].map(t => (p.rootPc + t.pc) % 12);
};

export function reduceSong(s: SongState, a: SongAction): SongState {
  switch (a.type) {
    case "restart":
      return initialSong(s.song, s.tracker.prevHeld, s.keyValue);
    case "skip":
      return { ...advance(s), tracker: freshAttempt(s.tracker.prevHeld), settling: false, lastPlayed: false };
    case "held": {
      const prev = s.tracker.prevHeld;
      const added = a.notes.filter(n => !prev.includes(n));
      if (s.settling && prev.every(n => a.notes.includes(n))) {
        const last = tonesOf(s.prompts[(s.index + s.prompts.length - 1) % s.prompts.length]);
        if (added.every(n => last.includes(n % 12))) return { ...s, tracker: freshAttempt(a.notes) };
      }
      // A chord has to be struck: a repeated chord isn't played by still holding it, nor C by letting go of Am7's A.
      // Optional tones (a seventh chord's 5th) may be left out, as lead-sheet voicings do
      const struck = s.tracker.pressed || added.length > 0;
      const { attempt: tracker, outcome } = trackAttempt(
        s.tracker,
        a.notes,
        notes => struck && isChord(notes, s.prompts[s.index], { allowOmissions: true }),
      );
      if (outcome.kind === "match")
        return {
          ...advance(s),
          tracker,
          settling: true,
          lastPlayed: true,
          chordsAnswered: s.chordsAnswered + 1,
          chordsFirstTry: s.chordsFirstTry + (s.missed ? 0 : 1),
        };
      if (outcome.kind === "miss") return { ...s, tracker, settling: false, attempt: outcome.notes, missed: true };
      return { ...s, tracker, settling: false };
    }
  }
}

/** The key the chords are in, or null */
export const songKey = (s: SongState): KeyContext | null => buildKey(s.keyValue);

/** A chord type's label on the editor's buttons */
export const songTypeLabel = (label: string) => (/^[A-Z]/.test(label) ? label : prettyAcc(label));
