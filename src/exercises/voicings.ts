// Jazz piano voicings for chord practice: the chord asked for, played in a set shape rather than any voicing.
// Each voicing lists the chord types it applies to and its forms (drop 2's four, by top note; rootless A and B).
// A form is its tones low to high, each the nearest above the one before, so a form is one exact shape and judging
// compares shapes: any octave, but the exact spacing. Some voicings may have the root added below (any distance).
import { Interval, Note } from "tonal";
import type { ChordPrompt, VoicingPrompt } from "./chordPrompt";
import { inversionTones } from "./inversions";
import { randomInt, type Rng } from "./random";

export interface VoicingForm {
  /** e.g. "3rd on top", "A" */
  label: string;
  /** Intervals above the root ("3M", "9M"), low to high; each sits the nearest above the one before */
  tones: readonly string[];
  /** How many of them, from the bottom, the left hand plays */
  lh: number;
}

export interface Voicing {
  id: string;
  name: string;
  /** What it is, in a line */
  about: string;
  /** Chord template ids it applies to */
  types: readonly string[];
  /** The left hand may add the root below it, at any distance */
  rootBelow: boolean;
  forms(type: string): VoicingForm[];
}

const DEGREE_NAMES: Record<number, string> = { 1: "root", 3: "3rd", 4: "4th", 5: "5th", 6: "6th", 7: "7th" };

/** Sixth and seventh chords: four tones, so each has four close positions to drop voices from */
const FOUR_TONE_TYPES = ["6", "m6", "maj7", "7", "m7", "m7b5", "dim7", "mMaj7", "7sus4"];

/**
 * Drop voicings: from each close position (four tones within an octave), the voices `fromTop` (1 = the top voice)
 * dropped an octave, into the left hand. One form per top note, root on top first.
 */
function dropForms(type: string, fromTop: readonly number[]): VoicingForm[] {
  const tones = inversionTones(type);
  return tones
    .map((_, i) => {
      const close = [...tones.slice(i), ...tones.slice(0, i)];
      const dropped = close.filter((_, j) => fromTop.includes(close.length - j));
      const kept = close.filter(t => !dropped.includes(t));
      return { top: (i + tones.length - 1) % tones.length, form: [...dropped, ...kept], lh: dropped.length };
    })
    .sort((a, b) => a.top - b.top)
    .map(({ form, lh }) => ({
      label: `${DEGREE_NAMES[form[form.length - 1].degree] ?? form[form.length - 1].degree} on top`,
      tones: form.map(t => t.interval),
      lh,
    }));
}

/** Rootless A (3rd at the bottom) and B (7th or 6th at the bottom), played by the left hand. Ninths share them. */
const ROOTLESS: Record<string, { a: string[]; b: string[] }> = {
  maj7: { a: ["3M", "5P", "7M", "9M"], b: ["7M", "9M", "3M", "5P"] },
  m7: { a: ["3m", "5P", "7m", "9M"], b: ["7m", "9M", "3m", "5P"] },
  "7": { a: ["3M", "13M", "7m", "9M"], b: ["7m", "9M", "3M", "13M"] },
  "6": { a: ["3M", "5P", "6M", "9M"], b: ["6M", "9M", "3M", "5P"] },
  m6: { a: ["3m", "5P", "6M", "9M"], b: ["6M", "9M", "3m", "5P"] },
};
const ROOTLESS_OF: Record<string, string> = { maj9: "maj7", m9: "m7", "9": "7" };

const single = (label: string, tones: string[], lh: number) => () => [{ label, tones, lh }];

/** Root position, close: the chord's tones stacked from the root, each the next one up, all in one hand */
function rootPositionForm(type: string): VoicingForm[] {
  const tones = inversionTones(type).map(t => t.interval);
  return [{ label: "", tones, lh: tones.length }];
}

/** Shells: root, 3rd and 7th (6th on a sixth chord) in the left hand, the 7th on top or the 3rd on top (a 10th) */
function shellForms(type: string): VoicingForm[] {
  const [root, third, , seventh] = inversionTones(type);
  return [
    {
      label: `${DEGREE_NAMES[seventh.degree]} on top`,
      tones: [root.interval, third.interval, seventh.interval],
      lh: 3,
    },
    { label: `${DEGREE_NAMES[third.degree]} on top`, tones: [root.interval, seventh.interval, third.interval], lh: 3 },
  ];
}

export const VOICINGS: readonly Voicing[] = [
  {
    id: "rootPosition",
    name: "Root position",
    about: "the chord's tones stacked in thirds from the root, as close as they go (C E G B)",
    types: ["M", "m", "dim", "aug", "sus2", "sus4", ...FOUR_TONE_TYPES],
    rootBelow: false,
    forms: rootPositionForm,
  },
  {
    id: "shell",
    name: "Shell",
    about: "root, 3rd and 7th (6th on sixth chords) in the left hand, the 7th or the 3rd on top; no 5th",
    types: ["6", "m6", "maj7", "7", "m7", "mMaj7"],
    rootBelow: false,
    forms: shellForms,
  },
  {
    id: "drop2",
    name: "Drop 2",
    about: "a close voicing with its second voice from the top dropped an octave into the left hand",
    types: FOUR_TONE_TYPES,
    rootBelow: true,
    forms: type => dropForms(type, [2]),
  },
  {
    id: "drop3",
    name: "Drop 3",
    about: "a close voicing with its third voice from the top dropped an octave into the left hand",
    types: FOUR_TONE_TYPES,
    rootBelow: true,
    forms: type => dropForms(type, [3]),
  },
  {
    id: "drop24",
    name: "Drop 2 and 4",
    about: "a close voicing with its second and fourth voices from the top dropped an octave into the left hand",
    types: FOUR_TONE_TYPES,
    rootBelow: true,
    forms: type => dropForms(type, [2, 4]),
  },
  {
    id: "rootless",
    name: "Rootless",
    about: "3rd and 7th with the 9th and the 5th (13th on dominants), no root; the root may go below",
    types: ["6", "m6", "maj7", "7", "m7", "maj9", "9", "m9"],
    rootBelow: true,
    forms: type => {
      const r = ROOTLESS[ROOTLESS_OF[type] ?? type];
      return [
        { label: "A", tones: r.a, lh: 4 },
        { label: "B", tones: r.b, lh: 4 },
      ];
    },
  },
  {
    id: "soWhat",
    name: "So What",
    about: "three 4ths and a major 3rd up from the root (left hand root, 4th, ♭7; right hand ♭3, 5)",
    types: ["m7"],
    rootBelow: false,
    forms: single("", ["1P", "4P", "7m", "10m", "12P"], 3),
  },
  {
    id: "barron",
    name: "Kenny Barron",
    about: "stacked 5ths in each hand (left hand root, 5th, 9th; right hand ♭3, ♭7, 11th)",
    types: ["m7", "m9"],
    rootBelow: false,
    forms: single("", ["1P", "5P", "9M", "10m", "14m", "18P"], 3),
  },
];

/** The chord practice setting: "any" (any voicing, the default) or a voicing id */
export const VOICING_CHOICES: readonly string[] = ["any", ...VOICINGS.map(v => v.id)];
export const sanitizeVoicing = (v: unknown): string => (VOICING_CHOICES.includes(v as string) ? (v as string) : "any");

export const voicingById = (id: string): Voicing | undefined => VOICINGS.find(v => v.id === id);
export function requireVoicing(id: string): Voicing {
  const v = voicingById(id);
  if (!v) throw new Error(`Unknown voicing: ${id}`);
  return v;
}

/** The chord types a voicing can ask for from those selected: the selection's, or all of its own if none fit */
export function voicingTypes(v: Voicing, selected: readonly string[]): { types: string[]; filterIgnored: boolean } {
  const kept = v.types.filter(t => selected.includes(t));
  return kept.length ? { types: kept, filterIgnored: false } : { types: [...v.types], filterIgnored: true };
}

/** The prompt's voicing forms: the required one, or all of them */
export function promptForms(prompt: ChordPrompt): VoicingForm[] {
  if (!prompt.voicing) return [];
  const forms = requireVoicing(prompt.voicing.id).forms(prompt.type);
  return prompt.voicing.form == null ? forms : [forms[prompt.voicing.form]];
}

/** Asks for the chord in a voicing: a random form of it when `specific`, otherwise any of its forms */
export function withVoicing(
  rng: Rng,
  prompt: ChordPrompt,
  id: string,
  specific: boolean,
  filterIgnored = false,
): ChordPrompt {
  const n = requireVoicing(id).forms(prompt.type).length;
  const { inversion: _, ...rest } = prompt;
  const voicing: VoicingPrompt = specific && n > 1 ? { id, form: randomInt(rng, n) } : { id };
  if (filterIgnored) voicing.filterIgnored = true;
  return { ...rest, voicing };
}

const pcOf = (interval: string) => ((Interval.semitones(interval) % 12) + 12) % 12;

/** A form's shape: semitones above its lowest note, low to high */
export function formShape(form: VoicingForm): number[] {
  const pcs = form.tones.map(pcOf);
  const out = [0];
  for (let i = 1; i < pcs.length; i++) out.push(out[i - 1] + ((pcs[i] - pcs[i - 1] + 12) % 12 || 12));
  return out;
}

/** Whether the notes (MIDI, low to high) are the form on this root: its exact shape, in any octave */
export function isForm(notes: readonly number[], rootPc: number, form: VoicingForm, rootBelow: boolean): boolean {
  const shape = formShape(form);
  // The root added below, with the left hand
  if (rootBelow && notes.length === shape.length + 1 && notes[0] % 12 === rootPc)
    return isForm(notes.slice(1), rootPc, form, false);
  if (notes.length !== shape.length) return false;
  if ((((notes[0] - rootPc - pcOf(form.tones[0])) % 12) + 12) % 12 !== 0) return false;
  return shape.every((x, i) => notes[i] - notes[0] === x);
}

/** Whether the notes are the prompt's chord in its voicing (any of its forms, unless one is required) */
export function isVoiced(notes: readonly number[], prompt: ChordPrompt): boolean {
  if (!prompt.voicing) return false;
  const v = requireVoicing(prompt.voicing.id);
  return promptForms(prompt).some(f => isForm(notes, prompt.rootPc, f, v.rootBelow));
}

/** The pitch classes a voiced prompt sounds (with extensions the chord type lacks, like a rootless 7th's 13th) */
export function voicedPcs(prompt: ChordPrompt): number[] {
  return [...new Set(promptForms(prompt).flatMap(f => f.tones.map(iv => (prompt.rootPc + pcOf(iv)) % 12)))];
}

/** The form's notes, spelled from the prompt's root, low to high: ["G", "C", "E", "B"] */
export const spellForm = (prompt: ChordPrompt, form: VoicingForm): string[] =>
  form.tones.map(iv => Note.pitchClass(Note.transpose(prompt.root, iv)));

/** For feedback: the required form, or the form nearest what was played (same top note, else same bottom) */
export function closestForm(prompt: ChordPrompt, notes: readonly number[]): VoicingForm {
  const forms = promptForms(prompt);
  const pcAt = (f: VoicingForm, i: number) => (prompt.rootPc + pcOf(f.tones.at(i)!)) % 12;
  if (!notes.length) return forms[0];
  const top = notes[notes.length - 1] % 12,
    bottom = notes[0] % 12;
  return forms.find(f => pcAt(f, -1) === top) ?? forms.find(f => pcAt(f, 0) === bottom) ?? forms[0];
}

/** The voicing a prompt asks for, as shown: "Drop 2, 3rd on top", "Rootless A", "So What" (empty with none) */
export function voicingLabel(prompt: ChordPrompt): string {
  if (!prompt.voicing) return "";
  const v = requireVoicing(prompt.voicing.id);
  const form = prompt.voicing.form == null ? "" : v.forms(prompt.type)[prompt.voicing.form].label;
  return !form ? v.name : form.length === 1 ? `${v.name} ${form}` : `${v.name}, ${form}`;
}
