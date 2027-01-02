// The song editor: a dialog for entering a song's chords. Pick a root, then a type, and the chord is added; pick a chord
// already there to change, duplicate or remove it. A section (a run of chords) is picked by its first and last chord, and
// can be repeated at the end or duplicated in place. Every change is saved as it's made, so closing loses nothing; Undo
// takes changes back while the editor is open.
// DOM only: src/app/songs.ts saves.
import {
  CHORDS_MAX,
  copySection,
  SONG_ROOT_ROWS,
  SONG_TYPE_GROUPS,
  songTypeLabel,
  type Song,
  type SongChord,
} from "../exercises/songs";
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
    `<div class="seTools"><span class="seHint" aria-live="polite"></span><span class="seActions">` +
    `<button type="button" data-do="section">Select section</button>` +
    `<button type="button" data-do="end" title="Add a copy to the end of the song">Repeat at end</button>` +
    `<button type="button" data-do="duplicate" title="Add a copy right after it">Duplicate</button>` +
    `<button type="button" data-do="remove">Remove</button>` +
    `<button type="button" data-do="undo">Undo</button></span></div>` +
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
  /** The chords picked, first and last (the same for one chord), or null while adding to the end */
  let picked: { from: number; to: number } | null = null;
  /** Select section was pressed: the next chord pressed is its first, or (once `from` is known) its last */
  let picking: { from: number | null } | null = null;
  /** The chords before each change, for Undo */
  let undo: (readonly SongChord[])[] = [];
  /** What the last press did, shown in place of the hint until the next */
  let note = "";
  /** The root picked for the chord being added */
  let root: string | null = null;
  /** Delete was pressed once and asks again */
  let deleting = false;

  function render() {
    if (!song) return;
    const count = picked ? picked.to - picked.from + 1 : 0;
    /** The one chord being changed */
    const chord = picked && count === 1 && !picking ? song.chords[picked.from] : null;
    const adding = !picked && !picking;
    const slot = root ? chordSymbolHtml(root, "") + "…" : "+";
    const isOn = (i: number) => (picking ? i === picking.from : !!picked && i >= picked.from && i <= picked.to);
    strip.innerHTML =
      song.chords
        .map(
          (c, i) =>
            `<button type="button" class="seChord${isOn(i) ? " on" : ""}" data-chord="${i}" aria-pressed="${isOn(i)}">` +
            `${chordSymbolHtml(c.root, requireTemplate(c.type).symbol)}</button>`,
        )
        .join("") +
      `<button type="button" class="seChord seNext${adding ? " on" : ""}" data-chord="next" aria-label="Add a chord">${slot}</button>`;
    hint.textContent =
      note ||
      (picking
        ? `Press the section's ${picking.from == null ? "first" : "last"} chord`
        : chord
          ? "Pick a new root or type for this chord"
          : picked
            ? `${count} chords selected`
            : root
              ? "Now pick its type to add it"
              : "Pick the next chord's root");
    const tool = (id: string) => q<HTMLButtonElement>(`[data-do="${id}"]`);
    tool("section").hidden = count > 1 || (!picking && song.chords.length < 2);
    tool("section").textContent = picking ? "Cancel" : "Select section";
    for (const id of ["end", "duplicate", "remove"]) tool(id).hidden = !picked || !!picking;
    for (const id of ["end", "duplicate"]) tool(id).disabled = song.chords.length + count > CHORDS_MAX;
    tool("undo").hidden = !undo.length || !!picking;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-root]")) {
      b.classList.toggle("on", b.dataset.root === (chord ? chord.root : root));
      b.disabled = !chord && !adding;
    }
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-type]")) {
      b.classList.toggle("on", b.dataset.type === chord?.type);
      b.disabled = !chord && (!root || song.chords.length >= CHORDS_MAX);
    }
    del.textContent = deleting ? "Press again to delete" : "Delete song";
    del.hidden = !song.chords.length;
  }

  function setChords(chords: readonly SongChord[]) {
    undo.push(song!.chords);
    song = { ...song!, chords };
    on.change(song);
  }
  const replace = (i: number, c: Partial<SongChord>) =>
    setChords(song!.chords.map((was, j) => (j === i ? { ...was, ...c } : was)));

  function pressChord(i: number | null, extend: boolean) {
    root = null;
    if (i == null) picked = picking = null;
    else if (picking && picking.from == null) picking = { from: i };
    else if (picking || (extend && picked)) {
      const from = picking ? picking.from! : picked!.from;
      picked = { from: Math.min(from, i), to: Math.max(from, i) };
      picking = null;
    } else picked = picked?.from === i && picked.to === i ? null : { from: i, to: i };
  }

  function act(what: string) {
    if (!song) return;
    if (what === "section") {
      // From a chord already picked, it's the section's first
      picking = picking ? null : { from: picked ? picked.from : null };
      root = null;
    } else if (what === "undo") {
      const chords = undo.pop();
      if (!chords) return;
      song = { ...song, chords };
      on.change(song);
      picked = root = null;
    } else if (picked) {
      const { from, to } = picked,
        n = to - from + 1;
      if (what === "end") {
        // Still picked, so pressing again repeats it again
        setChords(copySection(song.chords, from, to, song.chords.length));
        note = `Added ${n} chord${n === 1 ? "" : "s"} to the end: ${song.chords.length} in all`;
      } else if (what === "duplicate") {
        // The copy is what's picked, ready to be changed: this is also how to put a chord in between
        setChords(copySection(song.chords, from, to, to + 1));
        picked = { from: from + n, to: to + n };
      } else if (what === "remove") {
        setChords(song.chords.filter((_, i) => i < from || i > to));
        picked = null;
      }
    }
  }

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
    note = "";
    const d = b.dataset;
    if (d.chord) pressChord(d.chord === "next" ? null : Number(d.chord), e.shiftKey);
    else if (d.root) {
      if (picked) replace(picked.from, { root: d.root });
      else root = d.root;
    } else if (d.type) {
      if (picked) replace(picked.from, { type: d.type });
      else if (root) {
        setChords([...song.chords, { root, type: d.type }]);
        root = null;
      }
    } else if (d.do) act(d.do);
    // Drawing the chords again loses a long song's place among them
    const top = strip.scrollTop;
    render();
    strip.scrollTop = top;
    if (d.do === "end") strip.scrollTop = strip.scrollHeight;
    else if (!picking) strip.querySelector(".on")?.scrollIntoView({ block: "nearest" });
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
      picked = picking = root = null;
      undo = [];
      note = "";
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
