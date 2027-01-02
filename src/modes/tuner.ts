// The Tuner page: listens to the microphone and shows how far a guitar or ukulele string is from its note. Not a
// practice mode: nothing is recorded, and played MIDI notes do nothing here.
import { micProblem, type Mic, type openMic } from "../audio/mic";
import type { TonePlayer } from "../audio/tones";
import type { keepAwake } from "../app/wakeLock";
import { detectPitch, levelOf, MIN_HZ } from "../tuner/pitch";
import { createTracker, type Reading } from "../tuner/tracker";
import { hzToMidi, lowestHz, stringMidi, tuningById } from "../tuner/tunings";
import type { TunerModel, TunerView } from "../views/tunerView";
import type { AppStore, Mode } from "./performance";

/** How often the microphone is read */
export const READ_MS = 50;
/** How long a string's note plays, with the microphone ignored so the tuner doesn't read its own sound */
export const HEAR_MS = 2500;

export function startTuner({
  store,
  views: { tuner: view, tones },
  openMic: open,
  keepAwake: stayAwake,
}: {
  store: AppStore;
  views: { tuner: TunerView; tones: TonePlayer };
  openMic: typeof openMic;
  keepAwake: typeof keepAwake;
}): Mode {
  let state: TunerModel["state"] = "off";
  let problem = "";
  let mic: Mic | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let locked: number | null = null;
  let reading: Reading | null = null;
  let playing = false;
  let playTimer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up on every start and stop, so a microphone granted after a stop is let go of at once */
  let session = 0;

  const options = () => store.getState().settings.tuner;
  const newTracker = () => createTracker(tuningById(options().tuning).strings, locked);
  let tracker = newTracker();

  const render = () => view.render({ state, playing, problem, options: options(), locked, reading });
  function restartReading() {
    tracker = newTracker();
    reading = null;
    render();
  }

  function read() {
    if (!mic || playing) return;
    const time = performance.now();
    const samples = mic.read();
    if (mic.dead()) return stopListening(micProblem({ name: "NoSoundError" }));
    const { tuning, a4 } = options();
    const pitch = detectPitch(samples, mic.sampleRate, Math.max(MIN_HZ, lowestHz(tuningById(tuning).strings, a4)));
    const next = tracker.push(pitch && hzToMidi(pitch.hz, a4), time, levelOf(samples), pitch?.octaveGain);
    if (next === reading) return;
    reading = next;
    render();
  }

  function stopListening(why = "") {
    session++;
    clearInterval(timer);
    mic?.close();
    mic = null;
    state = "off";
    problem = why;
    restartReading();
  }

  async function startListening() {
    const mine = ++session;
    state = "asking";
    problem = "";
    render();
    try {
      const opened = await open(() => {
        if (mine === session) stopListening("The microphone was disconnected.");
      });
      if (mine !== session) return opened.close();
      mic = opened;
      state = "on";
      timer = setInterval(read, READ_MS);
      render();
    } catch (e) {
      if (mine === session) stopListening(micProblem(e));
    }
  }

  // iOS only mutes the microphone when the browser goes to the background, and keeps it in use: let go of it here.
  // It isn't taken again on coming back, so it's only ever on because Start was pressed.
  const away = () => {
    if (state !== "off") stopListening("Stopped while the page was in the background. Press Start to go on.");
  };
  const onVisibility = () => {
    if (document.hidden) away();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", away);
  const letSleep = stayAwake();

  view.show({
    toggle: () => (state === "off" ? void startListening() : stopListening()),
    pickString(i) {
      locked = locked === i ? null : i;
      restartReading();
    },
    hear() {
      if (locked == null) return;
      const { tuning, a4 } = options();
      tones.stopNotes();
      tones.play(stringMidi(tuningById(tuning).strings[locked]) + 12 * Math.log2(a4 / 440), 0, HEAR_MS / 1000);
      playing = true;
      clearTimeout(playTimer);
      playTimer = setTimeout(
        () => {
          playing = false;
          render();
        },
        HEAR_MS + tones.latency() * 1000,
      );
      restartReading();
    },
    setOptions: options => store.dispatch({ type: "setTunerOptions", options }),
  });
  const off = store.subscribe((s, prev) => {
    if (s.settings.tuner === prev.settings.tuner) return;
    if (s.settings.tuner.tuning !== prev.settings.tuner.tuning) locked = null;
    restartReading();
  });
  render();

  return {
    stop() {
      off();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", away);
      letSleep();
      clearTimeout(playTimer);
      tones.stopNotes();
      stopListening();
      view.clear();
    },
  };
}
