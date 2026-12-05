// Presenters for the drills: sight reading, chord and progression practice, and ear training.

import type { ChordPracticeState } from "../../exercises/chordPractice";
import type { PromptStyle } from "../../exercises/chordPrompt";
import { answerOrder, qualityLabel, type ChordEarState } from "../../exercises/chordEar";
import { degreeName, type EarState, type MelodyState } from "../../exercises/earTraining";
import type { ProgressionState } from "../../exercises/progressions";
import { noteName, READING_PARTS, READING_RANGES, type ReadingState } from "../../exercises/sightReading";
import {
  chromaOf,
  prettyAcc,
  prettyText,
  requireKey,
  requireTemplate,
  templateById,
  type KeyContext,
} from "../../theory";
import { chordSymbolHtml } from "../chordName";
import { esc } from "../html";
import { chordStepHtml, describeMiss, inversionName, romanHtml } from "./chords";
import { stepHtml } from "./steps";
import type { AnswerBox, AnswerSlot } from "../answerBoard";
import { midiNoteName } from "../../input/midiMap";
import { stayCloseReach } from "../../exercises/chordPractice";
import { closestForm, requireVoicing, spellForm, voicingLabel } from "../../exercises/voicings";
import { intervalLabel, intervalNotes, intervalOrder, type IntervalEarState } from "../../exercises/intervalEar";
import {
  chordsText,
  numeralLabel,
  numeralsText,
  wrongNow,
  type ProgressionEarState,
} from "../../exercises/progressionEar";
import type { PracticeDisplay } from "./view";

const scoreText = (s: { answered: number; firstTry: number }) =>
  s.answered ? `${s.firstTry} / ${s.answered} right first time` : "";

/** A key with its relative: a song moved to a signature may be in either */
const withRelative = (k: KeyContext) =>
  prettyAcc(k.mode === "major" ? `${k.label} / ${k.scale[5]} minor` : `${k.label} / ${k.scale[2]} major`);

/** Sight reading: the notes are on the staff, so no prompt here, except a song's title and composer; a wrong note is
 *  named, and an octave out says which way (for a chord, when it's one of the chord's notes in another octave) */
export function sightReadingDisplay(s: ReadingState): PracticeDisplay {
  const key = requireKey(s.prompt.keyValue);
  const m = s.prompt.music;
  const n = s.prompt.steps.length;
  const single = s.prompt.steps.every(step => step.length === 1);
  let feedback = "";
  if (s.status === "correct") {
    feedback = m
      ? `✓ All ${n} ${single ? "notes" : "notes and chords"}`
      : "✓ " + s.prompt.steps.map(step => prettyAcc(step[0].name)).join(" ");
  } else if (s.status === "wrong" && s.played == null) {
    feedback = "✗ Play the chord's notes together";
  } else if (s.status === "wrong" && s.played != null) {
    const step = s.prompt.steps[s.index],
      played = s.played;
    const near = step.filter(t => t.note % 12 === played % 12 && !s.struck.includes(t.note));
    feedback =
      near.length === 1
        ? `✗ Right note, wrong octave: ${played < near[0].note ? "too low" : "too high"}`
        : `✗ That was ${prettyAcc(noteName(played, key))}${step.length > 1 ? ", not in this chord" : ""}. Try again`;
  }
  const progress = `${single ? "note " : ""}${Math.min(s.index + 1, n)} of ${n}`;
  const score = s.answered ? `${s.firstTry} / ${s.answered} lines right first time` : "";
  if (m) {
    const part = m.part === "voice" ? "" : ` · ${READING_PARTS[m.part].replace("Piano, ", "")}`;
    return {
      label: single
        ? "Play this, note by note, at this pitch"
        : "Play this, note by note and chord by chord, at this pitch",
      promptHtml: `<div class="seqTitle">${esc(m.source.title)}</div><div class="excerptBy">${esc(m.source.composer)} · ${m.arranged ? "melody from OpenScore Lieder, bass added" : "from OpenScore Lieder"}</div>`,
      size: "sequence",
      sub: `${withRelative(key)}${part} · level ${m.level} · ${progress}`,
      status: s.status,
      feedback,
      score,
    };
  }
  return {
    label: n === 1 ? "Play this note, at this pitch" : "Play these notes, left to right, at this pitch",
    promptHtml: "",
    size: "note",
    sub: `${prettyAcc(key.label)} · ${READING_RANGES[s.prompt.range].label.toLowerCase()} · ${progress}`,
    status: s.status,
    feedback,
    score,
  };
}

/** Sight reading while the songs load, or when they couldn't (opened as a local file, the browser won't fetch them) */
export function readingLoadingDisplay(
  failed: boolean,
  fromFile = typeof location !== "undefined" && location.protocol === "file:",
): PracticeDisplay {
  if (failed && fromFile) {
    return {
      label: "Songs need the online version (GitHub Pages) or a local server",
      promptHtml: "",
      size: "note",
      sub: "Opened as a file, the page can't load them; choose Generated notes to read here",
      status: "waiting",
      feedback: "",
      score: "",
    };
  }
  return {
    label: failed ? "Couldn't load the songs" : "Loading songs…",
    promptHtml: "",
    size: "note",
    sub: failed ? "Check the connection and choose the level again, or choose Generated notes" : "",
    status: "waiting",
    feedback: "",
    score: "",
  };
}

/** Browsers start audio only after a click or key press on the page (a MIDI note doesn't count) */
const SOUND_WAITING = "Tap or click anywhere, or press a computer key, to start";

/** Ear training: the degree circle is the display (its pings say right or wrong), so no prompt and no feedback here:
 *  just the instruction, the score and, while stopped or waiting for audio, how to start */
export function earDisplay(s: EarState, soundBlocked: boolean, running: boolean): PracticeDisplay {
  const base = { promptHtml: "", size: "note", status: "waiting", feedback: "", score: scoreText(s) } as const;
  if (!running) {
    return {
      ...base,
      label: soundBlocked ? "Ready" : "Stopped",
      sub: soundBlocked ? SOUND_WAITING : "Press Start to hear the note again",
      stopLabel: "Start",
    };
  }
  return {
    ...base,
    label: "Play the degree you hear over the drone, in any octave, or tap it below (or press 1–7)",
    sub: soundBlocked ? SOUND_WAITING : "",
    stopLabel: "Stop",
  };
}

/** Ear-training melodies: a dot per note, green once played back, its degree revealed underneath (the root's from
 *  the start) */
export function earMelodyDisplay(
  s: MelodyState,
  degrees: readonly string[],
  soundBlocked: boolean,
  running: boolean,
): PracticeDisplay {
  const key = requireKey(s.prompt.keyValue);
  const steps = s.prompt.notes.map((n, i) =>
    stepHtml(
      i < s.index ? "done" : i === s.index && running ? "current" : "upcoming",
      "•",
      i < s.index || i === 0 ? esc(prettyAcc(n.degree)) : "",
    ),
  );
  const promptHtml = `<div class="seqRow">${steps.join("")}</div>`;
  if (!running) {
    return {
      label: soundBlocked ? "Ready" : "Stopped",
      promptHtml,
      size: "sequence",
      sub: soundBlocked ? SOUND_WAITING : "Press Start to hear the melody again",
      status: "waiting",
      feedback: "",
      score: scoreText(s),
      stopLabel: "Start",
    };
  }
  let feedback = "";
  if (s.status === "correct") feedback = "✓ " + s.prompt.notes.map(n => prettyAcc(n.name)).join(" ");
  else if (s.status === "wrong" && s.played != null) {
    const pc = s.played % 12,
      target = s.prompt.notes[s.index].note;
    feedback =
      pc === target % 12
        ? `✗ Right note, wrong octave: ${s.played < target ? "too low" : "too high"}`
        : `✗ That was ${prettyAcc(degreeName(pc - chromaOf(key.tonic)))} (${prettyAcc(key.spell[pc])}). Listen again`;
  }
  const n = s.prompt.notes.length - 1;
  return {
    label: "Play it back from the root, in order, at the same pitch, or tap the degrees below",
    promptHtml,
    size: "sequence",
    sub: soundBlocked
      ? "Tap or click anywhere, or press a computer key, to start the sound"
      : `Root ${prettyAcc(key.tonic)} + ${n} notes · degrees ${degrees.map(prettyAcc).join(", ")}`,
    status: s.status,
    feedback,
    score: scoreText(s),
    stopLabel: "Stop",
  };
}

export function chordPracticeDisplay(
  s: ChordPracticeState,
  key: KeyContext | null,
  stayClose = false,
): PracticeDisplay {
  const t = requireTemplate(s.prompt.type);
  const roman = s.prompt.roman;
  // A Roman numeral prompt carries its own key (a random one when none is selected)
  const romanKey = roman ? requireKey(roman.keyValue) : null;
  const promptKey = romanKey ?? key;
  const inv = s.prompt.inversion;
  // Slash bass for inversions; root position has none
  const slash = inv && inv.number > 0 ? inv.bass : "";
  let feedback = "";
  if (s.status === "correct")
    feedback = roman ? `✓ ${prettyAcc(s.prompt.root + t.symbol + (slash ? "/" + slash : ""))}` : "✓ Correct";
  // Stay close: how far the top note may move (a whole step, unless the chord has no tone that near)
  const reach = stayClose && s.lastTop != null ? stayCloseReach(s.lastTop, s.prompt) : 2;
  const within = reach > 2 ? `within ${reach} half steps` : "within a whole step";
  if (s.status === "wrong" && s.attempt && s.jumped && s.lastTop != null)
    feedback = `✗ Right chord, but the top note moved from ${midiNoteName(s.lastTop)} to ${midiNoteName(s.attempt[s.attempt.length - 1])}: keep it ${within}`;
  else if (s.status === "wrong" && s.attempt && s.prompt.voicing) feedback = "✗ " + voicingMiss(s.prompt, s.attempt);
  else if (s.status === "wrong" && s.attempt) feedback = "✗ " + describeMiss(s.prompt, s.attempt, promptKey);
  // Stay close: where the top note has to be, from the last chord's
  const closeText =
    stayClose && s.lastTop != null
      ? ` · top note ${within} of ${midiNoteName(s.lastTop)}`
      : stayClose
        ? " · the next chords stay close to this one"
        : "";
  const voicing = s.prompt.voicing;
  const invText = inv
    ? " · " + inversionName(inv.number)
    : voicing
      ? ` · ${voicingLabel(s.prompt)}` +
        (voicing.form == null && requireVoicing(voicing.id).forms(s.prompt.type).length > 1 ? ", any form" : "") +
        (voicing.filterIgnored ? " · none of the selected chord types has this voicing, so its own" : "")
      : "";
  // A chord name drawn from a key says which
  const keyText =
    s.prompt.inKey && key
      ? ` · in ${prettyAcc(key.label)}` +
        (s.prompt.inKey.filterIgnored ? " · no selected chord type is in this key, so any triad" : "")
      : "";
  return {
    label: inv
      ? "Play this chord, with this note in the bass"
      : voicing
        ? `Play this chord as a ${requireVoicing(voicing.id).name} voicing` +
          (stayClose && s.lastTop != null ? ", close to the last one" : "")
        : stayClose && s.lastTop != null
          ? "Play this chord, close to the last one"
          : "Play this chord, any voicing or inversion",
    promptHtml: roman ? romanHtml(roman.numeral, inv?.number) : chordSymbolHtml(s.prompt.root, t.symbol, slash),
    size: "chord",
    sub:
      (roman && romanKey
        ? `in ${prettyAcc(romanKey.label)}${invText}` +
          (roman.filterIgnored ? " · no selected chord type is in this key, so any triad" : "")
        : prettyText(`${s.prompt.root} ${t.name}`) + invText + keyText) + closeText,
    status: s.status,
    feedback,
    score: scoreText(s),
  };
}

/** A miss in a voicing: the notes it wanted, by hand: "Drop 2, 3rd on top, from the bottom: left hand G, right hand C E B" */
function voicingMiss(prompt: ChordPracticeState["prompt"], notes: number[]): string {
  const v = requireVoicing(prompt.voicing!.id);
  const form = closestForm(prompt, notes);
  const names = spellForm(prompt, form).map(prettyAcc);
  const root = v.rootBelow ? `, with the root ${prettyAcc(prompt.root)} below if you like` : "";
  const hands =
    form.lh >= names.length
      ? names.join(" ")
      : `left hand ${names.slice(0, form.lh).join(" ")}, right hand ${names.slice(form.lh).join(" ")}`;
  const label =
    prompt.voicing!.form == null && form.label
      ? `${v.name}${form.label.length === 1 ? " " : ", "}${form.label}`
      : voicingLabel(prompt);
  return `${label}, from the bottom: ${hands}${root}`;
}

export function progressionDisplay(s: ProgressionState, style: PromptStyle): PracticeDisplay {
  const key = requireKey(s.prompt.keyValue);
  const steps = s.prompt.chords.map((c, i) =>
    chordStepHtml(c, style, i < s.index ? "done" : i === s.index && s.status !== "done" ? "current" : "upcoming"),
  );
  let feedback = "";
  if (s.status === "done") feedback = "✓ Progression complete";
  else if (s.status === "wrong" && s.attempt) feedback = "✗ " + describeMiss(s.prompt.chords[s.index], s.attempt, key);
  const score = s.chordsAnswered
    ? `${s.chordsFirstTry} / ${s.chordsAnswered} chords right first time` +
      (s.completed ? ` · ${s.completed} progression${s.completed > 1 ? "s" : ""}` : "")
    : "";
  return {
    label: "Play this progression, one chord at a time",
    promptHtml: steps.join('<span class="sep">–</span>'),
    size: "progression",
    sub: `${prettyAcc(s.prompt.name)} in ${prettyAcc(key.label)}`,
    status: s.status === "done" ? "correct" : s.status === "wrong" ? "wrong" : "waiting",
    feedback,
    score,
  };
}

/** The chord once named: "D♭ minor", "C dominant seventh, 1st inversion" */
function chordEarName(s: ChordEarState): string {
  const t = templateById(s.prompt.type);
  return t
    ? `${prettyAcc(s.prompt.root)} ${t.name}` + (s.prompt.inversion ? `, ${inversionName(s.prompt.inversion)}` : "")
    : "";
}

/**
 * Ear training, chord qualities, the answer board: one box per allowed type in the filter's order, numbered (the
 * number keys answer too). A wrong answer's box is struck through and can't be pressed again; once right, its box
 * names the chord.
 */
export function chordEarAnswers(s: ChordEarState, types: readonly string[], running: boolean): AnswerBox[] {
  return answerOrder(types).map((type, i) => {
    const right = s.status === "correct" && type === s.prompt.type,
      wrong = s.wrong.includes(type);
    return {
      id: type,
      label: qualityLabel(type),
      key: i < 9 ? i + 1 : undefined,
      state: right ? "right" : wrong ? "wrong" : "",
      detail: right ? chordEarName(s) : undefined,
      disabled: !running || s.status === "correct" || wrong,
    };
  });
}

/** Ear training, chord qualities, the practice panel: the answers are on the board, so just the instruction,
 *  feedback and score */
export function chordEarDisplay(
  s: ChordEarState,
  types: readonly string[],
  soundBlocked: boolean,
  running: boolean,
): PracticeDisplay {
  if (!running) {
    return {
      label: soundBlocked ? "Ready" : "Stopped",
      promptHtml: "",
      size: "chord",
      sub: soundBlocked ? SOUND_WAITING : "Press Start to hear the chord again",
      status: "waiting",
      feedback: "",
      score: scoreText(s),
      stopLabel: "Start",
    };
  }
  let feedback = "";
  if (s.status === "correct") feedback = `✓ ${chordEarName(s)}`;
  else if (s.status === "wrong")
    feedback = `✗ Not ${qualityLabel(s.wrong[s.wrong.length - 1]).toLowerCase()}. Listen again`;
  return {
    label: "Which kind of chord is it?",
    promptHtml: "",
    size: "chord",
    sub: soundBlocked ? SOUND_WAITING : `Choose a box, or press its number · ${answerOrder(types).length} kinds`,
    status: s.status,
    feedback,
    score: scoreText(s),
    stopLabel: "Stop",
  };
}

/**
 * Ear training, progressions: a box per numeral on offer (number keys 1, 2 … in order); wrong answers for the chord
 * being named are struck out until it's named.
 */
export function progressionEarAnswers(
  s: ProgressionEarState,
  numerals: readonly string[],
  running: boolean,
): AnswerBox[] {
  const wrongs = wrongNow(s);
  return numerals.map((n, i) => {
    const wrong = wrongs.includes(n);
    return {
      id: n,
      label: numeralLabel(n),
      key: i < 9 ? i + 1 : undefined,
      state: wrong ? "wrong" : "",
      disabled: !running || s.status === "correct" || wrong,
    };
  });
}

/**
 * A slot per chord: named (numeral and chord) once answered; "?" on the one being named (red after a wrong answer);
 * the rest show their place, and can be picked to name next
 */
export function progressionEarSlots(s: ProgressionEarState): AnswerSlot[] {
  return s.prompt.chords.map((c, i) =>
    s.named[i]
      ? { label: numeralLabel(c.numeral), detail: c.name, state: "done" }
      : i === s.selected && s.status !== "correct"
        ? { label: "?", detail: String(i + 1), state: s.status === "wrong" ? "wrong" : "current" }
        : { label: "", detail: String(i + 1), state: "todo" },
  );
}

/** Ear training, progressions, the practice panel: the key, the instruction, feedback and score */
export function progressionEarDisplay(
  s: ProgressionEarState,
  soundBlocked: boolean,
  running: boolean,
): PracticeDisplay {
  const key = `${prettyAcc(s.prompt.tonic)} ${s.prompt.mode}`;
  if (!running) {
    return {
      label: soundBlocked ? "Ready" : "Stopped",
      promptHtml: "",
      size: "chord",
      sub: soundBlocked ? SOUND_WAITING : "Press Start to hear the progression again",
      status: "waiting",
      feedback: "",
      score: scoreText(s),
      stopLabel: "Start",
    };
  }
  let feedback = "";
  if (s.status === "correct") feedback = `✓ ${numeralsText(s.prompt)}: ${chordsText(s.prompt)}`;
  else if (s.status === "wrong")
    feedback = `✗ Chord ${s.selected + 1} isn't ${numeralLabel(wrongNow(s)[wrongNow(s).length - 1])}. Listen again`;
  return {
    label: `Name each chord · ${key}`,
    promptHtml: "",
    size: "chord",
    sub: soundBlocked
      ? SOUND_WAITING
      : `The key is set up first, then ${s.prompt.chords.length} chords. Name them in any order: pick a slot (or ← →), then a box or its number`,
    status: s.status,
    feedback,
    score: scoreText(s),
    stopLabel: "Stop",
  };
}

/**
 * Ear training, intervals: a box per interval on offer, smallest first (number keys 1, 2 …); the right one names the
 * notes once found, wrong ones are struck out
 */
export function intervalEarAnswers(s: IntervalEarState, intervals: readonly string[], running: boolean): AnswerBox[] {
  return intervalOrder(intervals).map((id, i) => {
    const right = s.status === "correct" && id === s.prompt.interval,
      wrong = s.wrong.includes(id);
    return {
      id,
      label: intervalLabel(id),
      key: i < 9 ? i + 1 : undefined,
      state: right ? "right" : wrong ? "wrong" : "",
      detail: right ? intervalNotes(s.prompt) : undefined,
      disabled: !running || s.status === "correct" || wrong,
    };
  });
}

/** Ear training, intervals, the practice panel: the instruction, feedback and score (the answers are on the board) */
export function intervalEarDisplay(
  s: IntervalEarState,
  intervals: readonly string[],
  soundBlocked: boolean,
  running: boolean,
): PracticeDisplay {
  if (!running) {
    return {
      label: soundBlocked ? "Ready" : "Stopped",
      promptHtml: "",
      size: "chord",
      sub: soundBlocked ? SOUND_WAITING : "Press Start to hear the notes again",
      status: "waiting",
      feedback: "",
      score: scoreText(s),
      stopLabel: "Start",
    };
  }
  let feedback = "";
  if (s.status === "correct") feedback = `✓ ${intervalLabel(s.prompt.interval)}: ${intervalNotes(s.prompt)}`;
  else if (s.status === "wrong") {
    const name = intervalLabel(s.wrong[s.wrong.length - 1]).toLowerCase();
    feedback = `✗ Not ${/^[aeiou]/.test(name) ? "an" : "a"} ${name}. Listen again`;
  }
  const how = { up: "lower note first", down: "upper note first", together: "both together" }[s.prompt.direction];
  return {
    label: "How far apart are the two notes?",
    promptHtml: "",
    size: "chord",
    sub: soundBlocked
      ? SOUND_WAITING
      : `Played ${how} · choose a box, or press its number · ${intervalOrder(intervals).length} intervals`,
    status: s.status,
    feedback,
    score: scoreText(s),
    stopLabel: "Stop",
  };
}
