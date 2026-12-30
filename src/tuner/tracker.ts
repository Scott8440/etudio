// Turns the detector's stream of pitches into a steady reading: smooths it, holds it briefly after the string dies
// away, and picks the note it's measured against: the picked string's, else the closest string's (chromatic: the closest
// note of any kind).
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
  /** A pitch (MIDI with a fraction) or null for none, at `time` (ms); the reading to show now */
  push(midi: number | null, time: number): Reading | null;
  reset(): void;
}

/** @param strings the tuning's notes ([] for chromatic) @param locked the one string to measure against, if chosen */
export function createTracker(strings: readonly string[], locked: number | null = null): Tracker {
  const notes = strings.map(stringMidi);
  let recent: number[] = [];
  let last: Reading | null = null;
  let heardAt = -Infinity;

  function targetFor(midi: number): { target: number; string: number | null } {
    if (locked != null) return { target: notes[locked], string: locked };
    const off = (note: number) => Math.abs(note - midi);
    const closest = notes.length ? notes.reduce((a, b) => (off(b) < off(a) ? b : a)) : Math.round(midi);
    // About halfway between two notes, stay on the one it was on
    const target = last && off(last.target) - off(closest) < SWITCH_BY ? last.target : closest;
    return { target, string: notes.length ? notes.indexOf(target) : null };
  }

  return {
    push(midi, time) {
      if (midi == null) {
        if (time - heardAt > HOLD_MS) last = null;
        else if (last?.live && time - heardAt > GAP_MS) last = { ...last, live: false };
        return last;
      }
      if (time - heardAt > GAP_MS) recent = [];
      heardAt = time;
      recent = [...recent, midi].slice(-MEDIAN_OF);
      // The first pitches of a pluck: wait for a few to agree
      if (recent.length < 3) return last;
      const middle = [...recent].sort((a, b) => a - b)[recent.length >> 1];
      const to = targetFor(middle);
      const cents = Math.round((middle - to.target) * 100);
      last = { ...to, cents, inTune: Math.abs(cents) <= IN_TUNE_CENTS, live: true };
      return last;
    },
    reset() {
      recent = [];
      last = null;
      heardAt = -Infinity;
    },
  };
}
