// Turns the detector's stream of pitches into a steady reading: smooths it, holds it briefly after the string dies
// away, and picks the note it's measured against: the picked string's, else the closest string's (chromatic: the closest
// note of any kind).
//
// One pluck is one string, but it isn't heard as one pitch throughout: as its partials die away at different rates the
// detector can jump to the octave, and other strings ring along. On a guitar a G3 heard an octave up is closest to the
// E4 string. So within a pluck the reading stays with the string it began on; a new pluck shows as a rise in level.
import { SILENCE_RMS } from "./pitch";
import { stringMidi } from "./tunings";

/** Within this many cents of the note counts as in tune */
export const IN_TUNE_CENTS = 4;
/** The reading is the median of this many pitches: a stray one (a pluck's attack, a wrong octave) doesn't show */
const MEDIAN_OF = 5;
/** Silent this long, the next pitch starts afresh */
const GAP_MS = 300;
/** How long the last reading stays up, dimmed, after the string dies away */
export const HOLD_MS = 4000;
/** The reading moves to another note once that's this much closer (semitones) than the one it was on */
const SWITCH_BY = 0.2;
/** The level rising this many times over, within RISE_OVER readings, is a new pluck */
const RISE = 2;
const RISE_OVER = 4;
/** Within a pluck, a pitch this far (semitones) from the last is another note, not the string being tuned */
const SAME_NOTE = 1;
/** How near (semitones) a pitch is to a multiple or fraction of the string's to be taken for the string misheard */
const MISHEARD_WITHIN = 0.3;
/** A misheard pitch wins over the one it's taken for by being this much closer (semitones) to a string */
const CLOSER_BY = 1;
/** An octave gain that shows a weak fundamental an octave down */
const WEAK_FUNDAMENTAL = 0.002;
/** Strings are often far flat, when new or retuned, but hardly ever this far sharp (semitones): a pitch that far above
 *  the highest string is the octave of a lower one */
const TOO_SHARP = 2;
/** Another note heard this many times in a row is a new string after all, plucked too softly to show as a rise */
const PERSISTS = 12;

export interface Reading {
  /** The note measured against, as MIDI */
  target: number;
  /** The string tuned to that note, by its index in the tuning; null when chromatic */
  string: number | null;
  /** How far off the target, in whole cents (minus is flat) */
  cents: number;
  inTune: boolean;
  /** Sounding now, rather than held from before */
  live: boolean;
}

export interface Tracker {
  /** A pitch (MIDI with a fraction) or null for none, at `time` (ms), how loud the sound was (RMS), and the detector's
   *  `octaveGain`; the reading to show now */
  push(midi: number | null, time: number, level: number, octaveGain?: number): Reading | null;
  reset(): void;
}

/** If `midi` is `of` heard at a multiple of its frequency or a fraction of it (up to 4): `midi` moved back to it */
function asMisheard(midi: number, of: number): number | null {
  for (const n of [2, 3, 4])
    for (const shift of [12 * Math.log2(n), -12 * Math.log2(n)])
      if (Math.abs(midi - shift - of) < MISHEARD_WITHIN) return midi - shift;
  return null;
}

/** @param strings the tuning's notes ([] for chromatic) @param locked the one string to measure against, if chosen */
export function createTracker(strings: readonly string[], locked: number | null = null): Tracker {
  const notes = strings.map(stringMidi);
  let recent: number[] = [];
  let last: Reading | null = null;
  let heardAt = -Infinity;
  /** The pitch of the string plucked last, and whether it's still that pluck */
  let plucked: number | null = null;
  let ringing = false;
  let levels: number[] = [];
  let silentSince: number | null = null;
  /** The pitches heard in a row that aren't the plucked string's */
  let others: number[] = [];

  const newPluck = () => {
    ringing = false;
    recent = [];
    others = [];
  };
  const offStrings = (midi: number) =>
    Math.min(...(locked != null ? [notes[locked]] : notes).map(note => Math.abs(note - midi)));

  /** The pitch an octave down if that's a string's and the pitch itself isn't near one: a phone's microphone can leave so
   *  little of a G3's fundamental that it's heard as G4, 3 semitones above the E4 string */
  function octaveDown(midi: number, octaveGain: number): number {
    if (!notes.length || offStrings(midi) - offStrings(midi - 12) <= CLOSER_BY) return midi;
    const tooSharp = midi - (locked != null ? notes[locked] : Math.max(...notes)) >= TOO_SHARP;
    return tooSharp || octaveGain > WEAK_FUNDAMENTAL ? midi - 12 : midi;
  }

  /** What to make of a pitch: itself, or the plucked string's that it's taken for, or null to leave it out */
  function judge(midi: number): number | null {
    // Chromatic is for anything that sounds a note, and goes by what it hears
    if (!notes.length || plucked == null) return midi;
    if (Math.abs(midi - plucked) < SAME_NOTE) {
      others = [];
      return midi;
    }
    const string = asMisheard(midi, plucked);
    if (string != null) {
      others = [];
      // Starting a pluck, the pitch heard is favoured; within one, the string it began on
      if (offStrings(midi) - offStrings(string) > (ringing ? -CLOSER_BY : CLOSER_BY)) return string;
      newPluck();
      plucked = midi;
      return midi;
    }
    if (!ringing) return midi;
    if (others.length && Math.abs(others[others.length - 1] - midi) >= SAME_NOTE) others = [];
    others.push(midi);
    if (others.length < PERSISTS) return null;
    newPluck();
    return midi;
  }

  function targetFor(midi: number): { target: number; string: number | null } {
    if (locked != null) return { target: notes[locked], string: locked };
    const off = (note: number) => Math.abs(note - midi);
    const closest = notes.length ? notes.reduce((a, b) => (off(b) < off(a) ? b : a)) : Math.round(midi);
    // About halfway between two notes, stay on the one it was on
    const target = last && off(last.target) - off(closest) < SWITCH_BY ? last.target : closest;
    return { target, string: notes.length ? notes.indexOf(target) : null };
  }

  return {
    push(heard, time, level, octaveGain = 0) {
      if (level > RISE * Math.min(...levels)) newPluck();
      levels = [...levels, level].slice(-RISE_OVER);
      if (level >= SILENCE_RMS) silentSince = null;
      else if (time - (silentSince ??= time) > GAP_MS) newPluck();

      const midi = heard == null ? null : judge(octaveDown(heard, octaveGain));
      if (midi == null) {
        if (time - heardAt > HOLD_MS) {
          last = null;
          newPluck();
        } else if (last?.live && time - heardAt > GAP_MS) last = { ...last, live: false };
        return last;
      }
      if (time - heardAt > GAP_MS) recent = [];
      heardAt = time;
      recent = [...recent, midi].slice(-MEDIAN_OF);
      // The first pitches of a pluck: wait for a few to agree
      if (recent.length < 3) return last;
      const middle = [...recent].sort((a, b) => a - b)[recent.length >> 1];
      plucked = middle;
      ringing = true;
      const to = targetFor(middle);
      const cents = Math.round((middle - to.target) * 100);
      last = { ...to, cents, inTune: Math.abs(cents) <= IN_TUNE_CENTS, live: true };
      return last;
    },
    reset() {
      recent = [];
      last = null;
      heardAt = -Infinity;
      plucked = null;
      levels = [];
      silentSince = null;
      newPluck();
    },
  };
}
