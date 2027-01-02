// The song editor: a dialog for entering a song's chords. Pick a root, then a type, and the chord is added; pick a chord
// already there to change, duplicate or remove it. Every change is saved as it's made, so closing loses nothing.
// DOM only: src/app/songs.ts saves.
import { SONG_ROOT_ROWS, SONG_TYPE_GROUPS, songTypeLabel, type Song, type SongChord } from "../exercises/songs";
import { prettyAcc, requireTemplate } from "../theory";
import { chordSymbolHtml } from "./chordName";
import { esc } from "./html";

export interface SongEditor {
  open(song: Song): void;
  isOpen(): boolean;
}

export function createSongEditor(
  dialog: HTMLDialogElement,
  on: {
    change(song: Song): void;
    remove(song: Song): void;
  },
): SongEditor {
  dialog.innerHTML =
    `<div class="seHead"><input type="text" class="seName" maxlength="80" placeholder="Song name" aria-label="Song name" autocomplete="off" />` +
    `<button type="button" class="seDone">Done</button></div>` +
    `<div class="seChords"></div>` +
    `<div class="seTools"><span class="seHint"></span><button type="button" data-do="duplicate">Duplicate</button>` +
    `<button type="button" data-do="remove">Remove</button></div>` +
    `<div class="seRoots">${SONG_ROOT_ROWS.flat()
      .map(r => (r ? `<button type="button" data-root="${esc(r)}">${esc(prettyAcc(r))}</button>` : `<span></span>`))
      .join("")}</div>` +
    `<div class="seTypes">${SONG_TYPE_GROUPS.map(
      g =>
        `<div class="seGroup"><div class="filterTitle">${esc(g.label)}</div>${g.types
          .map(t => `<button type="button" data-type="${esc(t.id)}">${esc(songTypeLabel(t.label))}</button>`)
          .join("")}</div>`,
    ).join("")}</div>` +
    `<div class="seFoot"><button type="button" class="seDelete">Delete song</button></div>`;
  const q = <T extends HTMLElement>(s: string) => dialog.querySelector<T>(s)!;
  const name = q<HTMLInputElement>(".seName"),
    strip = q(".seChords"),
    hint = q(".seHint"),
    del = q(".seDelete");

  let song: Song | null = null;
  /** The chord being changed, or null while adding to the end */
  let selected: number | null = null;
  /** The root picked for the chord being added */
  let root: string | null = null;
  /** Delete was pressed once and asks again */
  let deleting = false;

  function render() {
    if (!song) return;
    const chord = selected == null ? null : song.chords[selected];
    const slot = root ? chordSymbolHtml(root, "") + "…" : "+";
    strip.innerHTML =
      song.chords
        .map(
          (c, i) =>
            `<button type="button" class="seChord${i === selected ? " on" : ""}" data-chord="${i}" aria-pressed="${i === selected}">` +
            `${chordSymbolHtml(c.root, requireTemplate(c.type).symbol)}</button>`,
        )
        .join("") +
      `<button type="button" class="seChord seNext${chord ? "" : " on"}" data-chord="next" aria-label="Add a chord">${slot}</button>`;
    hint.textContent = chord
      ? "Pick a new root or type for this chord"
      : root
        ? "Now pick its type to add it"
        : "Pick the next chord's root";
    for (const b of dialog.querySelectorAll<HTMLElement>("[data-do]")) b.hidden = !chord;
    for (const b of dialog.querySelectorAll<HTMLElement>("[data-root]"))
      b.classList.toggle("on", b.dataset.root === (chord ? chord.root : root));
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-type]")) {
      b.classList.toggle("on", b.dataset.type === chord?.type);
      b.disabled = !chord && !root;
    }
    del.textContent = deleting ? "Press again to delete" : "Delete song";
    del.hidden = !song.chords.length;
  }

  function setChords(chords: readonly SongChord[]) {
    song = { ...song!, chords };
    on.change(song);
  }
  const replace = (i: number, c: Partial<SongChord>) =>
    setChords(song!.chords.map((was, j) => (j === i ? { ...was, ...c } : was)));

  dialog.addEventListener("click", e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || !song) return;
    if (b.classList.contains("seDone")) return dialog.close();
    if (b === del) {
      if (deleting) {
        on.remove(song);
        song = null;
        return dialog.close();
      }
      deleting = true;
      return render();
    }
    deleting = false;
    const d = b.dataset;
    if (d.chord) {
      const i = d.chord === "next" ? null : Number(d.chord);
      selected = i === selected ? null : i;
      root = null;
    } else if (d.root) {
      if (selected == null) root = d.root;
      else replace(selected, { root: d.root });
    } else if (d.type) {
      if (selected != null) replace(selected, { type: d.type });
      else if (root) {
        setChords([...song.chords, { root, type: d.type }]);
        root = null;
      }
    } else if (d.do === "duplicate" && selected != null) {
      // The copy is the one picked, ready to be changed: this is also how to put a chord in between
      setChords([...song.chords.slice(0, selected + 1), ...song.chords.slice(selected)]);
      selected++;
    } else if (d.do === "remove" && selected != null) {
      setChords(song.chords.filter((_, i) => i !== selected));
      selected = null;
    }
    render();
    strip.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  });
  name.addEventListener("input", () => {
    if (!song) return;
    song = { ...song, name: name.value.trim() };
    on.change(song);
  });
  dialog.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target === name) name.blur();
    // Typing and pressing buttons here plays no notes; Space presses the button rather than the pedal
    e.stopPropagation();
  });
  dialog.addEventListener("close", () => {
    (document.activeElement as HTMLElement | null)?.blur();
    // A song left without chords is nothing to keep
    if (song && !song.chords.length) on.remove(song);
    song = null;
  });

  return {
    open(s) {
      song = s;
      selected = root = null;
      deleting = false;
      name.value = s.name;
      render();
      dialog.showModal();
      if (s.name) name.blur();
      else name.focus();
    },
    isOpen: () => dialog.open,
  };
}
