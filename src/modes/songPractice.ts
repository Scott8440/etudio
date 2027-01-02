// Song practice mode: shows the picked song's chords on a wheel, waits for each to be played, and goes round again
// after the last. A song's key is set in the header's key picker as the song is opened; picking another there transposes
// what's played, not the saved song.
import {
  currentSong,
  initialSong,
  playedKey,
  reduceSong,
  songKey,
  type SongAction,
  type SongState,
} from "../exercises/songs";
import { noRecorder, type Recorder } from "../progress/recorder";
import { songDrillBody } from "../progress/records";
import { noSongDisplay, songDisplay, type PracticeView } from "../views/practice";
import type { StaffView } from "../views/staff";
import { createPerformanceDrawer, heldNotes, onPlayerInput, type AppStore, type Mode } from "./performance";

export function startSongPractice({
  store,
  views,
  recorder = noRecorder,
}: {
  store: AppStore;
  views: { staff: StaffView; practice: PracticeView; songEditor: { isOpen(): boolean } };
  recorder?: Recorder;
}): Mode {
  const picked = () => currentSong(store.getState().settings.songs, store.getState().settings.songId);
  /** Opening a song: the header picker goes to its key */
  const openKey = () => {
    const key = picked()?.key;
    if (key) store.dispatch({ type: "setKey", value: key });
  };
  const begin = (): SongState | null => {
    const song = picked();
    if (!song?.chords.length) return null;
    return initialSong(song, heldNotes(store.getState()), playedKey(song, store.getState().settings.keyValue));
  };
  openKey();
  let state = begin();
  /** When the time through being played began (its first note), and the counts then */
  let startedAt: number | null = null,
    before = { answered: 0, firstTry: 0 };
  const newPass = () => {
    startedAt = null;
    before = { answered: state?.chordsAnswered ?? 0, firstTry: state?.chordsFirstTry ?? 0 };
  };
  // Without a key, notes are spelled by the chord they make
  const drawer = createPerformanceDrawer(store, views, () => state && songKey(state));

  const render = (turned = false) => views.practice.render(state ? songDisplay(state, turned) : noSongDisplay);

  function apply(action: SongAction) {
    if (!state) return;
    const prev = state;
    state = reduceSong(state, action);
    if (action.type === "restart") newPass();
    else if (action.type === "held" && action.notes.length) startedAt ??= Date.now();
    // Once round: a time through with every chord skipped isn't one
    if (state.passes > prev.passes) {
      const answered = state.chordsAnswered - before.answered;
      if (answered)
        recorder.record(
          songDrillBody(
            state.song,
            state.keyValue,
            answered,
            state.chordsFirstTry - before.firstTry,
            startedAt == null ? 0 : Date.now() - startedAt,
          ),
        );
      newPass();
    }
    // Most key changes alter nothing on show, and drawing again would cut the wheel's turn short
    const moved = action.type !== "restart" && (state.index !== prev.index || state.passes !== prev.passes);
    if (moved || action.type === "restart" || state.attempt !== prev.attempt) render(moved);
  }

  const offInput = onPlayerInput(store, {
    held: notes => {
      // Finding a chord at the keys while entering a song isn't practising it
      if (!views.songEditor.isOpen()) apply({ type: "held", notes });
    },
  });
  let song = picked();
  const offSettings = store.subscribe((s, prev) => {
    if (s.settings === prev.settings) return;
    const was = song;
    song = picked();
    // Another song, or this one given another key
    if (song?.id !== was?.id || song?.key !== was?.key) openKey();
    else if (song === was && !(song?.key && s.settings.keyValue !== prev.settings.keyValue)) return;
    state = begin();
    newPass();
    render();
  });
  render();

  return {
    stop() {
      offInput();
      offSettings();
      drawer.stop();
    },
    skip: () => apply({ type: "skip" }),
    restart: () => apply({ type: "restart" }),
  };
}
