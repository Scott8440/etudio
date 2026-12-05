// Ear training, melodies: the root, then a few notes in the key; the player plays the notes back in order. A wrong
// note waits on its step and the melody plays again a second later. With a random tonic the key changes every
// PROMPTS_PER_KEY melodies. Stop silences everything and ignores played notes; Start plays the melody again.
// Rounds, replays and Stop/Start are the shared ear-drill runner's (earDrill.ts); this sounds the melody and draws it.
// On the ladder (the default) its level sets the degrees and the length (the shared ladder helper, ladderDrill.ts).
import type { PianoSound } from "../audio/piano";
import type { TonePlayer } from "../audio/tones";
import {
  degreeButtons,
  initialMelody,
  makeMelodyPrompt,
  MELODY_EAR_LADDER,
  pickTonic,
  playedMelody,
  reduceMelody,
  tonicMidi,
  type EarOptions,
  type MelodyAction,
  type MelodyPrompt,
  type MelodyState,
} from "../exercises/earTraining";
import { countInKey, keyRotation, rotateKey } from "../exercises/keyRotation";
import type { Rng } from "../exercises/random";
import { noRecorder, type Recorder } from "../progress/recorder";
import { melodyDrillBody } from "../progress/records";
import { buildKey } from "../theory";
import type { ProgressStore } from "../progress/store";
import { earMelodyDisplay, roundSummaryDisplay, type PracticeView } from "../views/practice";
import type { StaffView } from "../views/staff";
import type { DegreePadView } from "../views/degreePad";
import type { LadderPickView } from "../views/ladderPick";
import { createEarDrill, type EarDrill } from "./earDrill";
import { createLadderDrill, type LadderDrill } from "./ladderDrill";
import { createPerformanceDrawer, onPlayerInput, type AppStore, type Mode } from "./performance";
import type { RoundVizView } from "../views/roundViz";

/** Seconds from the root to the first note, and between notes; how long each note rings */
const ROOT_GAP_S = 1.1,
  NOTE_GAP_S = 0.65,
  NOTE_RING_S = 1.4;
/** How long "✓" stays up before the next melody */
const NEXT_PROMPT_MS = 1500;

export function startEarMelody({
  store,
  views,
  recorder = noRecorder,
  history = null,
  rng = Math.random,
}: {
  store: AppStore;
  views: {
    staff: StaffView;
    practice: PracticeView;
    tones: TonePlayer;
    roundViz: RoundVizView;
    /** The sampled piano, for the Piano sound (left out in tests, which then hear the simple tone) */
    piano?: PianoSound;
    /** Degree buttons to tap (left out in tests) */
    degreePad?: DegreePadView;
    /** The level picker (left out in tests) */
    melodyLadder?: LadderPickView;
  };
  recorder?: Recorder;
  history?: Promise<ProgressStore> | null;
  rng?: Rng;
}): Mode {
  const options = () => store.getState().settings.ear;
  /** The degrees and length played: on the ladder, its level's */
  const played = () => playedMelody(options());
  let keys = keyRotation(pickTonic(rng, options().tonic));

  /** The next melody: in the same key, or a new one (when the tonic is random and this key has had its turn) */
  function newPrompt(previous?: MelodyPrompt): MelodyPrompt {
    keys = rotateKey(keys, options().tonic, (choice, before) => pickTonic(rng, choice, before));
    const m = played();
    return makeMelodyPrompt(rng, keys.key, m.degrees, m.length, previous);
  }

  let stopped = false;
  function cut() {
    views.tones.stopNotes();
    views.piano?.allOff();
  }
  /** The root and then the melody (a little gap after the root), on the piano or the tone */
  function play(s: MelodyState) {
    const piano = options().melodySound === "piano" ? views.piano : undefined;
    s.prompt.notes.forEach((n, i) => {
      const at = i === 0 ? 0 : ROOT_GAP_S + (i - 1) * NOTE_GAP_S;
      if (piano) piano.play(n.note, 80, at, NOTE_RING_S);
      else views.tones.play(n.note, at, NOTE_RING_S);
    });
  }
  /** Cuts off anything still sounding, then plays once the piano's samples are in; then only if still wanted */
  function sound(s: MelodyState) {
    cut();
    const piano = options().melodySound === "piano" ? views.piano : undefined;
    if (!piano || piano.loaded()) return play(s);
    piano.load().then(
      () => {
        if (!stopped && drill.running() && drill.state().prompt === s.prompt) play(s);
      },
      e => console.error("Couldn't load the piano samples", e),
    );
  }

  const ladder: LadderDrill = createLadderDrill({
    ladder: MELODY_EAR_LADDER,
    enabled: () => options().melodyLadder,
    level: () => options().melodyLevel,
    counts: () => true,
    setLevel: melodyLevel => store.dispatch({ type: "setEarOptions", options: { melodyLevel } }),
    drill: (): EarDrill<unknown, unknown> => drill,
    picker: views.melodyLadder,
  });

  const drill = createEarDrill<MelodyPrompt, MelodyState, MelodyAction, EarOptions>(
    store,
    views,
    {
      drill: "melody",
      options: s => s.settings.ear,
      setup: () => `length:${played().length};degrees:${played().degrees.join(",")}`,
      ladder: () => (options().melodyLadder ? { id: MELODY_EAR_LADDER.id, level: options().melodyLevel } : null),
      initial: initialMelody(newPrompt()),
      reduce: reduceMelody,
      nextPrompt: newPrompt,
      freshPrompt(o, before, previous) {
        if (o.tonic !== before.tonic) keys = keyRotation(pickTonic(rng, o.tonic, keys.key));
        keys = countInKey(keys);
        const m = playedMelody(o);
        return makeMelodyPrompt(rng, keys.key, m.degrees, m.length, previous);
      },
      nextPromptMs: NEXT_PROMPT_MS,
      record: (s, answered, ms) => melodyDrillBody(s.prompt, played().degrees, answered, s.missed, ms),
      sound,
      silence: cut,
      display: (s, blocked, running) => ladder.playing(earMelodyDisplay(s, played().degrees, blocked, running)),
      summaryDisplay(summary) {
        const d = ladder.summary(summary, roundSummaryDisplay(summary, "Melodies"));
        return { ...d, skipLabel: ladder.nextLabel() };
      },
      // The drawer only redraws by itself on input; the melody and its key change here
      rendered(_s, { summary }) {
        drawer.schedule();
        views.degreePad?.show(degreeButtons(tonicMidi(keys.key), played().degrees, true));
        ladder.rendered(summary);
      },
    },
    recorder,
    history,
  );

  // The staff draws the melody as it's played back, the root shown (grey) from the start, spelled in its key. A right
  // note is drawn once, as entered; held keys are drawn (at the step wanted) only after a wrong one, to show what it was
  const drawer = createPerformanceDrawer(
    store,
    views,
    () => buildKey(drill.state().prompt.keyValue),
    () => {
      const state = drill.state();
      return {
        notes: state.prompt.notes
          .slice(0, Math.max(1, state.index))
          .map((n, i) => ({ midi: n.note, dim: i >= state.index })),
        slots: state.prompt.notes.length,
        heldAt: state.status === "wrong" ? undefined : null,
      };
    },
  );
  const offInput = onPlayerInput(store, { noteOn: note => drill.answer({ type: "play", note }) });
  drill.start();

  return {
    stop() {
      stopped = true;
      ladder.stop();
      offInput();
      views.degreePad?.show(null);
      drawer.stop();
      drill.stop();
    },
    skip: () => (ladder.showingSummary() ? ladder.nextRound() : drill.skip()),
    replay: drill.replay,
    toggleRunning: drill.toggleRunning,
  };
}
