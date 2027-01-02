// Song practice's controls: the picker of saved songs, and the New and Edit buttons that open the editor.
import { currentSong, songName } from "../exercises/songs";
import type { AppStore } from "../modes/performance";
import { uuid } from "../progress/recorder";
import type { Settings } from "../state/app";
import { createSongEditor, type SongEditor } from "../views/songEditor";
import { $, onPress } from "./dom";

export function setUpSongs(store: AppStore): SongEditor {
  const editor = createSongEditor($<HTMLDialogElement>("songEditor"), {
    change: song => {
      // A new song is saved with its first chord
      if (song.sections.length || store.getState().settings.songs.some(s => s.id === song.id))
        store.dispatch({ type: "saveSong", song });
    },
    remove: song => store.dispatch({ type: "deleteSong", id: song.id }),
  });
  const select = $<HTMLSelectElement>("songSel");
  const picked = (s: Settings) => currentSong(s.songs, s.songId);

  function show(s: Settings) {
    select.replaceChildren(...s.songs.map(song => new Option(songName(song), song.id)));
    select.value = picked(s)?.id ?? "";
    $("songPick").hidden = $("songEdit").hidden = $("songRestart").hidden = !s.songs.length;
  }
  show(store.getState().settings);
  store.subscribe((s, prev) => {
    if (s.settings.songs !== prev.settings.songs || s.settings.songId !== prev.settings.songId) show(s.settings);
  });
  select.onchange = () => {
    store.dispatch({ type: "setSong", id: select.value });
    select.blur(); // so computer-key note input keeps working
  };
  onPress("songNew", () => editor.open({ id: uuid(), name: "", sections: [] }));
  onPress("songEdit", () => {
    const song = picked(store.getState().settings);
    if (song) editor.open(song);
  });
  return editor;
}
