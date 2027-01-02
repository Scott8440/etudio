// The settings controls: each shows a setting and dispatches changes to it, and `showControls` shows just the ones
// the current mode (or page) uses.
import { KEY_PROGRESSION_LABELS, KEY_PROGRESSIONS, type KeyProgression } from "../exercises/keyOrder";
import { CHORD_KEYS, CHORD_PRACTICE_GROUPS } from "../exercises/chordPractice";
import type { PromptStyle } from "../exercises/chordPrompt";
import { EAR_DEGREES, EAR_TONICS, MELODY_LENGTHS, PROMPTS_PER_KEY } from "../exercises/earTraining";
import {
  PRESCRIPTIVE,
  type ExerciseOption,
  type ExerciseOptions,
  type PrescriptiveId,
} from "../exercises/prescriptive";
import {
  CHROMATIC_TONICS,
  DIRECTION_NAMES,
  ROUTINES,
  requireRoutine,
  type CircleDirection,
} from "../exercises/routines";
import type { MinorForm, ScaleHands, ScaleKind, ScaleOctaves } from "../exercises/scales";
import { PROGRESSION_LENGTHS, tonicName } from "../exercises/progressionEar";
import { INTERVAL_GROUPS, type IntervalPlay } from "../exercises/intervalEar";
import type { KeySigModes, KeySigMost } from "../exercises/keySignatures";
import type { CircleAsks } from "../exercises/circleQuiz";
import type { ArpeggioInversion } from "../exercises/technique";
import { levelsFor, type ReadingPart } from "../exercises/excerpts";
import {
  READING_KEYS,
  READING_LENGTHS,
  READING_LEVEL_CHOICES,
  READING_PARTS,
  READING_RANGES,
  type ReadingOptions,
  type ReadingRange,
} from "../exercises/sightReading";
import { pageSetup, viewOf } from "../modes/page";
import type { AppStore } from "../modes/performance";
import type { AppAction, AppState, EarKind, ModeId, Settings, TheoryKind } from "../state/app";
import type { Strictness, Subdivision } from "../timing/grid";
import { prettyAcc, prettyText, requireKey } from "../theory";
import { currentSong } from "../exercises/songs";
import { VOICING_CHOICES, voicingById } from "../exercises/voicings";
import { createFilterView, type FilterGroup } from "../views/filter";
import { fillKeySelect } from "../views/header";
import { $ } from "./dom";

/** Binds every settings control in the page to its setting. */
export function bindControls(store: AppStore) {
  // Most dispatches are notes being played: the controls only need to look again when a setting changed
  const onSettings = (show: (s: Settings) => void) =>
    store.subscribe((s, prev) => {
      if (s.settings !== prev.settings) show(s.settings);
    });

  function bindSelect(el: HTMLSelectElement, get: (s: Settings) => string, set: (value: string) => AppAction) {
    el.value = get(store.getState().settings);
    el.onchange = () => {
      store.dispatch(set(el.value));
      el.blur(); // so computer-key note input keeps working
    };
    onSettings(s => {
      if (el.value !== get(s)) el.value = get(s);
    });
  }

  function bindCheckbox(el: HTMLInputElement, get: (s: Settings) => boolean, set: (on: boolean) => AppAction) {
    el.checked = get(store.getState().settings);
    el.onchange = () => {
      store.dispatch(set(el.checked));
      el.blur();
    };
    onSettings(s => {
      el.checked = get(s);
    });
  }

  /** A number input: dispatches on change (Enter, the arrows, or leaving the field), showing the setting as clamped. */
  function bindNumber(el: HTMLInputElement, get: (s: Settings) => number, set: (value: number) => AppAction) {
    el.value = String(get(store.getState().settings));
    el.onchange = () => {
      if (el.value !== "" && Number.isFinite(el.valueAsNumber)) store.dispatch(set(el.valueAsNumber));
      el.value = String(get(store.getState().settings));
    };
    el.onkeydown = e => {
      if (e.key === "Enter" || e.key === "Escape") el.blur();
    };
    onSettings(s => {
      if (document.activeElement !== el) el.value = String(get(s));
    });
  }

  /**
   * A filter of grouped checkboxes (`<prefix>Filters`, a details element, with its `<prefix>FilterSummary` and
   * `<prefix>FilterBody`), showing a list setting; `min` of them stay checked.
   */
  function bindFilter(
    prefix: string,
    groups: readonly FilterGroup[],
    label: string,
    get: (s: Settings) => readonly string[],
    set: (selected: string[]) => AppAction,
    min?: number,
  ) {
    const summary = $(`${prefix}FilterSummary`);
    const filter = createFilterView(
      { summary, body: $(`${prefix}FilterBody`) },
      groups,
      label,
      selected => store.dispatch(set(selected)),
      min,
    );
    filter.render(get(store.getState().settings));
    $(`${prefix}Filters`).addEventListener("toggle", () => summary.blur()); // so Space stays the pedal
    store.subscribe((s, prev) => {
      if (get(s.settings) !== get(prev.settings)) filter.render(get(s.settings));
    });
  }

  fillKeySelect($("keySel"), true);
  fillKeySelect($("exKey"), false);
  bindSelect(
    $("keySel"),
    s => s.keyValue,
    value => ({ type: "setKey", value }),
  );
  bindCheckbox(
    $("optPedal"),
    s => s.includeSustained,
    on => ({ type: "setIncludeSustained", on }),
  );
  bindSelect(
    $("promptStyle"),
    s => s.promptStyle,
    style => ({ type: "setPromptStyle", style: style as PromptStyle }),
  );
  bindCheckbox(
    $("optInversions"),
    s => s.inversions,
    on => ({ type: "setInversions", on }),
  );
  for (const id of VOICING_CHOICES) {
    const v = voicingById(id);
    const o = new Option(v ? v.name : "Any", id);
    if (v) o.title = prettyText(`${v.name}: ${v.about}`);
    $("chordVoicing").append(o);
  }
  bindSelect(
    $("chordVoicing"),
    s => s.chordVoicing,
    value => ({ type: "setChordVoicing", value }),
  );
  bindCheckbox(
    $("optStayClose"),
    s => s.stayClose,
    on => ({ type: "setStayClose", on }),
  );
  for (const k of CHORD_KEYS) {
    const label =
      k === "none"
        ? "None"
        : k === "random"
          ? `Random (new key every ${PROMPTS_PER_KEY})`
          : prettyAcc(requireKey(k).label);
    $("chordKey").append(new Option(label, k));
  }
  bindSelect(
    $("chordKey"),
    s => s.chordKey,
    value => ({ type: "setChordKey", value }),
  );
  const setExercise = (options: Partial<ExerciseOptions>): AppAction => ({ type: "setExerciseOptions", options });
  bindSelect(
    $("exKey"),
    s => s.exercise.key,
    key => setExercise({ key }),
  );
  for (const p of KEY_PROGRESSIONS) $("exProgression").append(new Option(KEY_PROGRESSION_LABELS[p], p));
  bindSelect(
    $("exProgression"),
    s => s.exercise.progression,
    v => setExercise({ progression: v as KeyProgression }),
  );
  bindSelect(
    $("exOctaves"),
    s => String(s.exercise.octaves),
    v => setExercise({ octaves: Number(v) as ScaleOctaves }),
  );
  bindSelect(
    $("exInversion"),
    s => String(s.exercise.inversion),
    v => setExercise({ inversion: Number(v) as ArpeggioInversion }),
  );
  bindSelect(
    $("exScale"),
    s => s.exercise.scale,
    v => setExercise({ scale: v as ScaleKind }),
  );
  bindSelect(
    $("exHands"),
    s => s.exercise.hands,
    v => setExercise({ hands: v as ScaleHands }),
  );
  bindSelect(
    $("exMinorForm"),
    s => s.exercise.minorForm,
    v => setExercise({ minorForm: v as MinorForm }),
  );
  bindSelect(
    $("exChords"),
    s => (s.exercise.sevenths ? "sevenths" : "triads"),
    v => setExercise({ sevenths: v === "sevenths" }),
  );
  bindCheckbox(
    $("exRootPosition"),
    s => s.exercise.rootPosition,
    rootPosition => setExercise({ rootPosition }),
  );
  bindCheckbox(
    $("exMetronome"),
    s => s.exercise.metronome,
    metronome => setExercise({ metronome }),
  );
  bindNumber(
    $("exBpm"),
    s => s.exercise.bpm,
    bpm => setExercise({ bpm }),
  );
  bindSelect(
    $("exSubdivision"),
    s => String(s.exercise.subdivision),
    v => setExercise({ subdivision: Number(v) as Subdivision }),
  );
  bindSelect(
    $("exStrictness"),
    s => s.exercise.strictness,
    v => setExercise({ strictness: v as Strictness }),
  );
  bindNumber(
    $("latency"),
    s => s.latencyMs,
    ms => ({ type: "setLatency", ms }),
  );
  for (const t of EAR_TONICS) {
    $("earTonic").append(new Option(t === "random" ? `Random (new key every ${PROMPTS_PER_KEY})` : prettyAcc(t), t));
  }
  bindSelect(
    $("earTonic"),
    s => s.ear.tonic,
    tonic => ({ type: "setEarOptions", options: { tonic } }),
  );
  // Ear training, scale degrees and melodies: each on its ladder or free choice
  bindSelect(
    $("earDegreeLadder"),
    s => (s.ear.degreeLadder ? "ladder" : "free"),
    v => ({ type: "setEarOptions", options: { degreeLadder: v === "ladder" } }),
  );
  bindSelect(
    $("melodyLadder"),
    s => (s.ear.melodyLadder ? "ladder" : "free"),
    v => ({ type: "setEarOptions", options: { melodyLadder: v === "ladder" } }),
  );
  bindSelect(
    $("earChordLadder"),
    s => (s.earChords.ladder ? "ladder" : "free"),
    v => ({ type: "setEarChordOptions", options: { ladder: v === "ladder" } }),
  );
  bindSelect(
    $("earChordVoicing"),
    s => (s.earChords.inversions ? "inversions" : "root"),
    v => ({ type: "setEarChordOptions", options: { inversions: v === "inversions" } }),
  );
  // Ear training, intervals: on the ladder or free choice, how the two notes are played, and the sound
  // Ear training's type: each keeps its own options
  bindSelect(
    $("earKind"),
    s => s.earKind,
    v => ({ type: "setEarKind", kind: v as EarKind }),
  );
  bindSelect(
    $("earIntervalLadder"),
    s => (s.earIntervals.ladder ? "ladder" : "free"),
    v => ({ type: "setEarIntervalOptions", options: { ladder: v === "ladder" } }),
  );
  bindSelect(
    $("earIntervalPlay"),
    s => s.earIntervals.play,
    v => ({ type: "setEarIntervalOptions", options: { play: v as IntervalPlay } }),
  );
  bindSelect(
    $("earIntervalSound"),
    s => s.earIntervals.sound,
    v => ({ type: "setEarIntervalOptions", options: { sound: v === "piano" ? "piano" : "simple" } }),
  );
  // Ear training, progressions: the key (random, or a tonic: major or minor by the level) and chords per progression
  $("earProgKey").append(new Option(`Random (new key every ${PROMPTS_PER_KEY})`, "random"));
  for (let pc = 0; pc < 12; pc++)
    $("earProgKey").append(
      new Option(`${prettyAcc(tonicName(pc, "major"))} / ${prettyAcc(tonicName(pc, "minor"))}`, String(pc)),
    );
  bindSelect(
    $("earProgKey"),
    s => s.earProgressions.tonic,
    tonic => ({ type: "setEarProgressionOptions", options: { tonic } }),
  );
  for (const n of PROGRESSION_LENGTHS) $("earProgLength").append(new Option(String(n), String(n)));
  bindSelect(
    $("earProgLength"),
    s => String(s.earProgressions.length),
    v => ({ type: "setEarProgressionOptions", options: { length: Number(v) } }),
  );
  bindSelect(
    $("earChordSound"),
    s => s.earChords.sound,
    v => ({ type: "setEarChordOptions", options: { sound: v === "piano" ? "piano" : "simple" } }),
  );
  bindSelect(
    $("earChordPlay"),
    s => (s.earChords.broken ? "broken" : "together"),
    v => ({ type: "setEarChordOptions", options: { broken: v === "broken" } }),
  );
  bindSelect(
    $("melodySound"),
    s => s.ear.melodySound,
    v => ({ type: "setEarOptions", options: { melodySound: v === "simple" ? "simple" : "piano" } }),
  );
  // Theory quiz: which quiz, then each quiz's options
  bindSelect(
    $("theoryKind"),
    s => s.theoryKind,
    v => ({ type: "setTheoryKind", kind: v as TheoryKind }),
  );
  bindSelect(
    $("circleAsks"),
    s => s.circleQuiz.asks,
    v => ({ type: "setCircleQuizOptions", options: { asks: v as CircleAsks } }),
  );
  bindSelect(
    $("keySigKeys"),
    s => s.keySig.keys,
    v => ({ type: "setKeySigOptions", options: { keys: v as KeySigModes } }),
  );
  bindSelect(
    $("keySigMost"),
    s => String(s.keySig.most),
    v => ({ type: "setKeySigOptions", options: { most: Number(v) as KeySigMost } }),
  );
  for (const n of MELODY_LENGTHS) $("melodyLength").append(new Option(String(n), String(n)));
  bindSelect(
    $("melodyLength"),
    s => String(s.ear.melodyLength),
    v => ({ type: "setEarOptions", options: { melodyLength: Number(v) } }),
  );
  const setReading = (options: Partial<ReadingOptions>): AppAction => ({ type: "setReadingOptions", options });
  for (const [part, label] of Object.entries(READING_PARTS)) $("readingPart").append(new Option(label, part));
  bindSelect(
    $("readingPart"),
    s => s.reading.part,
    v => setReading({ part: v as ReadingPart }),
  );
  for (const l of READING_LEVEL_CHOICES) $("readingLevel").append(new Option("", String(l)));
  // The levels' names are the part's: a melody's and the piano's differ
  const nameLevels = (part: ReadingPart) =>
    [...$<HTMLSelectElement>("readingLevel").options].forEach(o => {
      const l = Number(o.value);
      o.text = l ? `${l} · ${levelsFor(part)[l - 1].name}` : "Generated notes";
    });
  nameLevels(store.getState().settings.reading.part);
  store.subscribe((s, p) => {
    if (s.settings.reading.part !== p.settings.reading.part) nameLevels(s.settings.reading.part);
  });
  bindSelect(
    $("readingLevel"),
    s => String(s.reading.level),
    v => setReading({ level: Number(v) }),
  );
  for (const n of READING_LENGTHS) $("readingLength").append(new Option(String(n), String(n)));
  bindSelect(
    $("readingLength"),
    s => String(s.reading.length),
    v => setReading({ length: Number(v) }),
  );
  for (const [id, r] of Object.entries(READING_RANGES)) $("readingRange").append(new Option(r.label, id));
  bindSelect(
    $("readingRange"),
    s => s.reading.range,
    v => setReading({ range: v as ReadingRange }),
  );
  for (const k of READING_KEYS) {
    $("readingKey").append(
      new Option(k === "random" ? `Random (new key every ${PROMPTS_PER_KEY})` : prettyAcc(requireKey(k).label), k),
    );
  }
  bindSelect(
    $("readingKey"),
    s => s.reading.key,
    key => setReading({ key }),
  );
  for (const r of ROUTINES) $("routineSel").append(new Option(r.name, r.id));
  bindSelect(
    $("routineSel"),
    s => s.routine.id,
    id => ({ type: "setRoutineOptions", options: { id } }),
  );
  bindSelect(
    $("routineDir"),
    s => s.routine.direction,
    direction => ({ type: "setRoutineOptions", options: { direction: direction as CircleDirection } }),
  );
  for (const t of CHROMATIC_TONICS) $("routineStart").append(new Option(prettyAcc(t), `${t}:major`));
  bindSelect(
    $("routineStart"),
    s => s.routine.start,
    start => ({ type: "setRoutineOptions", options: { start } }),
  );
  bindFilter(
    "chord",
    CHORD_PRACTICE_GROUPS,
    "Chord types",
    s => s.chordTypes,
    types => ({ type: "setChordTypes", types }),
  );
  // Ear training: which scale degrees it asks for (start with 1 and 5, add more as they get easy)
  bindFilter(
    "ear",
    [{ label: "Scale degrees", types: EAR_DEGREES }],
    "Degrees",
    s => s.ear.degrees,
    degrees => ({ type: "setEarOptions", options: { degrees } }),
  );
  // Ear training, intervals, with free choice: which intervals it plays (at least two, so there's a choice)
  bindFilter(
    "earInterval",
    INTERVAL_GROUPS,
    "Intervals",
    s => s.earIntervals.intervals,
    intervals => ({ type: "setEarIntervalOptions", options: { intervals } }),
    2,
  );
  // Ear training, chord qualities: which chord types it plays (the chord practice groups; at least two, so there's a choice)
  bindFilter(
    "earChord",
    CHORD_PRACTICE_GROUPS,
    "Chord types",
    s => s.earChords.types,
    types => ({ type: "setEarChordOptions", options: { types } }),
    2,
  );
}

const isPrescriptive = (id: ModeId): id is ModeId & PrescriptiveId => id in PRESCRIPTIVE;

/**
 * The exercises a mode runs (one, or a routine's), and the keys they are in: these decide which exercise options
 * apply. A routine sets each item's key itself, so its Key selector is hidden.
 */
function exercisesOf(s: Settings): { ids: PrescriptiveId[]; keys: string[]; ownKey: boolean } {
  if (isPrescriptive(s.mode)) return { ids: [s.mode], keys: [s.exercise.key], ownKey: true };
  if (s.mode !== "routines") return { ids: [], keys: [], ownKey: false };
  const items = requireRoutine(s.routine.id).items(s.routine.direction, s.routine.start);
  return {
    ids: [...new Set(items.map(i => i.exercise))],
    keys: items.map(i => i.options.key ?? s.exercise.key),
    ownKey: false,
  };
}

/** Shows the controls the mode uses: each exercise lists its options; the minor form only matters in minor keys. */
export function showControls(state: AppState) {
  const s = state.settings,
    id = s.mode,
    page = pageSetup(viewOf(state));
  $("pianoBtn").classList.toggle("on", s.pianoSound);
  $("pianoBtn").setAttribute("aria-pressed", String(s.pianoSound));
  $("progressBtn").classList.toggle("on", state.page === "progress");
  $("progressBtn").setAttribute("aria-pressed", String(state.page === "progress"));
  // Song practice: only a song with a key can be transposed, and only to keys of its mode
  const song = id === "songs" && state.page === "practice" ? currentSong(s.songs, s.songId) : null;
  $("keyPick").hidden = !page.headerKey || (id === "songs" && !song?.key);
  $("keyPick").title = song ? "Key to play the song in: another key transposes it" : "Key for free play";
  const songMode = song?.key?.split(":")[1];
  for (const el of $("keySel").querySelectorAll<HTMLOptionElement | HTMLOptGroupElement>(":scope > *"))
    el.hidden = el.disabled = !!songMode && el.label.toLowerCase() !== songMode;
  $("freeView").hidden = page.panel !== "chordName";
  $("practice").hidden = page.panel !== "practice";
  // The Progress, Reference and Tuner pages take the whole page: no staff, no practice card
  $("staffCard").hidden = $("chordCard").hidden = page.panel !== "chordName" && page.panel !== "practice";
  $("progressView").hidden = page.panel !== "progress";
  $("referenceView").hidden = page.panel !== "reference";
  $("referenceBtn").classList.toggle("on", state.page === "reference");
  $("referenceBtn").setAttribute("aria-pressed", String(state.page === "reference"));
  $("tunerView").hidden = page.panel !== "tuner";
  $("tunerBtn").classList.toggle("on", state.page === "tuner");
  $("tunerBtn").setAttribute("aria-pressed", String(state.page === "tuner"));
  $("staff").hidden = page.stage !== "staff" && page.stage !== "staffAnswers";
  $("degreeCircle").hidden = page.stage !== "degrees";
  $("answerBoard").hidden = page.stage !== "answers" && page.stage !== "staffAnswers" && page.stage !== "circleAnswers";
  $("circleQuiz").hidden = page.stage !== "circleAnswers";
  // The theory quiz: its picker, and the options of the quiz it's on
  $("theoryOptions").hidden = id !== "theory";
  for (const el of document.querySelectorAll<HTMLElement>("#theoryOptions [data-quiz]"))
    el.hidden = el.dataset.quiz !== s.theoryKind;
  const ex = exercisesOf(s);
  // Chord names vs Roman numerals matters wherever chords are prompted
  $("chordOptions").hidden = !(id === "chords" || id === "progressions" || ex.ids.some(e => PRESCRIPTIVE[e].chords));
  $("inversionsOpt").hidden =
    $("stayCloseOpt").hidden =
    $("chordFilters").hidden =
    $("chordKeyPick").hidden =
    $("chordVoicingPick").hidden =
      id !== "chords";
  // With a voicing, the checkbox asks for one of its forms (drop 2 with the 3rd on top, rootless A) instead
  $("inversionsText").textContent = s.chordVoicing === "any" ? "Specific inversions" : "Specific forms";
  $("inversionsOpt").title =
    s.chordVoicing === "any" ? "" : "A given form of the voicing: which chord tone is on top, or rootless A or B";
  // With no key, chord names are any chord, and Roman numerals get a key of their own each time
  $<HTMLSelectElement>("chordKey").options[0].text =
    s.promptStyle === "roman" ? "None (a new key every prompt)" : "None (any chord)";
  $("routineOptions").hidden = id !== "routines";
  // The direction picker names the routine's own directions: round the circle, or up and down chromatically
  const order = requireRoutine(s.routine.id).order;
  $("routineStartPick").hidden = !requireRoutine(s.routine.id).startsOn;
  for (const o of $<HTMLSelectElement>("routineDir").options)
    o.text = DIRECTION_NAMES[order][o.value as CircleDirection].long;
  $("songOptions").hidden = id !== "songs";
  $("readingOptions").hidden = id !== "reading";
  // Songs come as written; only generated lines have a length and a staff to choose
  $("readingLengthPick").hidden = $("readingRangePick").hidden = s.reading.level !== 0;
  $("readingPartPick").hidden = s.reading.level === 0;
  // Both ear-training modes share their options; melodies have no drone, so the tonic is just the key
  // Ear training: its type picker, and the options of the type it's on
  const view = viewOf(state);
  $("earKindPick").hidden = id !== "ear";
  const ear = view === "ear" || view === "earMelody";
  $("earOptions").hidden = !ear;
  // Chord qualities has its Replay on the answer board instead
  $("practiceReplay").hidden = !ear;
  $("earChordOptions").hidden = view !== "earChords";
  $("earProgOptions").hidden = view !== "earProgressions";
  $("earIntervalOptions").hidden = view !== "earIntervals";
  // On the ladder its level decides the intervals; with free choice the player does
  $("earIntervalLevelPick").hidden = !s.earIntervals.ladder;
  $("earIntervalFilters").hidden = s.earIntervals.ladder;
  // On the ladder its level decides the types and voicing; with free choice the player does
  $("earChordLevelPick").hidden = !s.earChords.ladder;
  $("earChordVoicingPick").hidden = $("earChordFilters").hidden = s.earChords.ladder;
  $("melodySoundPick").hidden = $("melodyLadderPick").hidden = view !== "earMelody";
  $("earDegreeLadderPick").hidden = view !== "ear";
  // On a ladder its level decides the degrees (and a melody's length); with free choice the player does
  const onLadder = view === "earMelody" ? s.ear.melodyLadder : s.ear.degreeLadder;
  $("earDegreeLevelPick").hidden = view !== "ear" || !s.ear.degreeLadder;
  $("melodyLevelPick").hidden = view !== "earMelody" || !s.ear.melodyLadder;
  $("melodyLengthPick").hidden = view !== "earMelody" || s.ear.melodyLadder;
  $("earFilters").hidden = onLadder;
  $("earTonicLabel").textContent = view === "earMelody" ? "Key" : "Drone";
  const used = new Set<ExerciseOption>(ex.ids.flatMap(e => PRESCRIPTIVE[e].options));
  // A routine sets each item's key and moves through them itself
  if (!ex.ownKey) {
    used.delete("key");
    used.delete("progression");
  }
  $("exerciseOptions").hidden = !used.size;
  for (const el of document.querySelectorAll<HTMLElement>("#exerciseOptions [data-option]")) {
    const option = el.dataset.option as ExerciseOption;
    // The minor form matters only for the key's own scale in a minor key
    el.hidden =
      !used.has(option) ||
      (option === "minorForm" &&
        (!ex.keys.some(k => k.endsWith(":minor")) || (ex.ownKey && s.exercise.scale === "chromatic")));
  }
  $("metronomeDetails").hidden = !s.exercise.metronome;
}
