// The song editor: a dialog for entering a song's chords. Pick a root, then a type, and the chord is added; then, if
// it matters, its inversion. Pick a chord already there to change, duplicate or remove it. The chords are in sections, one
// under another: drag a section by its handle to move it (or the arrow keys on the handle), and the button under them
// starts a new one or repeats one (dropping a section on it repeats that one). Every change is saved as it's made, so
// closing loses nothing; Undo takes changes back while the editor is open.
// DOM only: src/app/songs.ts saves.
import {
  CHORDS_MAX,
  joinSection,
  moveSection,
  sectionLabels,
  SONG_ROOT_ROWS,
  songChord,
  songPrompt,
  SONG_TYPE_GROUPS,
  songTypeLabel,
  splitSection,
  type Song,
  type SongChord,
  type SongSection,
} from "../exercises/songs";
import { atInversion, inversionTones } from "../exercises/inversions";
import { prettyAcc } from "../theory";
import { chordSymbolHtml } from "./chordName";
import { fillKeySelect } from "./header";
import { esc } from "./html";
import { songChordHtml } from "./practice";

export interface SongEditor {
  open(song: Song): void;
  isOpen(): boolean;
}

/** How many of a section's chords its Repeat button shows */
const REPEAT_PREVIEW = 4;
/** Dragging within this of the list's top or bottom (px) scrolls it, by this much a frame */
const DRAG_EDGE = 28;
const DRAG_SCROLL = 6;

/** The inversion buttons: any (-1), then by number */
const INVERSION_LABELS = ["Any inversion", "Root position", "1st", "2nd", "3rd"];

export function createSongEditor(
  dialog: HTMLDialogElement,
  on: {
    change(song: Song): void;
    remove(song: Song): void;
  },
): SongEditor {
  dialog.innerHTML =
    `<div class="seHead"><input type="text" class="seName" maxlength="80" placeholder="Song name" aria-label="Song name" autocomplete="off" />` +
    `<label class="pick seKey">Key <select></select></label>` +
    `<button type="button" class="seDone">Done</button></div>` +
    `<div class="seChords"></div>` +
    `<div class="seTools"><span class="seHint" aria-live="polite"></span><span class="seActions">` +
    `<button type="button" data-do="split">Start section here</button>` +
    `<button type="button" data-do="join">Join section above</button>` +
    `<button type="button" data-do="duplicate" title="Add a copy right after it">Duplicate</button>` +
    `<button type="button" data-do="remove">Remove</button>` +
    `<button type="button" data-do="undo">Undo</button></span></div>` +
    `<div class="seInversions" role="group" aria-label="Inversion">` +
    INVERSION_LABELS.map((l, i) => `<button type="button" data-inversion="${i - 1}">${esc(l)}</button>`).join("") +
    `</div>` +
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
    key = q<HTMLSelectElement>(".seKey select"),
    strip = q(".seChords"),
    hint = q(".seHint"),
    del = q(".seDelete");

  fillKeySelect(key);
  key.options[0].text = "Not set";

  let song: Song | null = null;
  /** Its sections as they're being edited: a new one is empty until it gets a chord, and only then saved */
  let sections: readonly SongSection[] = [[]];
  /** The section chords are added to */
  let target = 0;
  /** The chord picked (its section, and its place in it), or null while adding */
  let picked: { s: number; c: number } | null = null;
  /** The chord just added, whose inversion can still be picked */
  let added: { s: number; c: number } | null = null;
  /** The button under the sections was pressed: what it can add shows */
  let choosing = false;
  /** The sections before each change, for Undo */
  let undo: (readonly SongSection[])[] = [];
  /** What the last press did, shown in place of the hint until the next */
  let note = "";
  /** The root picked for the chord being added */
  let root: string | null = null;
  /** Delete was pressed once and asks again */
  let deleting = false;

  function render() {
    if (!song) return;
    const chord = picked ? sections[picked.s][picked.c] : null;
    const total = sections.flat().length,
      several = sections.length > 1;
    const labels = sectionLabels(sections);
    const slot = (s: number) => (s === target && root ? chordSymbolHtml(root, "") + "…" : "+");
    strip.innerHTML =
      sections
        .map((chords, s) => {
          const name = labels[s] ? `section ${labels[s]}` : "new section";
          const handle = several
            ? `<button type="button" class="seHandle" data-handle="${s}" title="Drag to move" aria-label="Move ${name}: drag, or arrow keys">` +
              `<span aria-hidden="true">⠿</span>${labels[s]}</button>` +
              `<button type="button" class="seDrop" data-drop="${s}" title="Remove this section" aria-label="Remove ${name}">✕</button>`
            : "";
          const buttons = chords.map((c, i) => {
            const on = picked?.s === s && picked.c === i;
            return (
              `<button type="button" class="seChord${on ? " on" : ""}" data-section="${s}" data-chord="${i}" aria-pressed="${on}">` +
              `${songChordHtml(songPrompt(c))}</button>`
            );
          });
          return (
            `<div class="seSection" role="group" aria-label="${name}">${handle ? `<div class="seSide">${handle}</div>` : ""}` +
            `<div class="seRow">${buttons.join("")}` +
            `<button type="button" class="seChord seNext${!picked && s === target ? " on" : ""}" data-section="${s}" data-chord="next" aria-label="Add a chord to ${name}">${slot(s)}</button>` +
            `</div></div>`
          );
        })
        .join("") + (total ? addHtml(labels, total) : "");
    hint.textContent =
      note ||
      (chord
        ? "Pick a new root, type or inversion"
        : root
          ? "Now pick its type to add it"
          : added
            ? "Pick its inversion if it matters, or the next chord's root"
            : "Pick the next chord's root");
    const tool = (id: string) => q<HTMLButtonElement>(`[data-do="${id}"]`);
    tool("split").hidden = !picked || picked.c === 0;
    tool("join").hidden = !picked || picked.c > 0 || picked.s === 0;
    for (const id of ["duplicate", "remove"]) tool(id).hidden = !picked;
    tool("duplicate").disabled = total >= CHORDS_MAX;
    tool("undo").hidden = !undo.length;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-root]")) {
      b.classList.toggle("on", b.dataset.root === (chord ? chord.root : root));
    }
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-type]")) {
      b.classList.toggle("on", b.dataset.type === chord?.type);
      b.disabled = !chord && (!root || total >= CHORDS_MAX);
    }
    // For the chord being changed, or the one just added: named by the bass note once there's a chord
    const at = picked ?? added;
    const inverted = at && sections[at.s][at.c];
    for (const b of dialog.querySelectorAll<HTMLButtonElement>("[data-inversion]")) {
      const n = Number(b.dataset.inversion);
      b.disabled = !inverted || (n >= 0 && !inversionTones(inverted.type)[n]);
      const bass = n > 0 && inverted && !b.disabled ? atInversion(songPrompt(inverted), n).inversion!.bass : "";
      b.textContent = INVERSION_LABELS[n + 1] + (bass ? ` (/${prettyAcc(bass)})` : "");
      b.classList.toggle("on", !!inverted && (inverted.inversion ?? -1) === n);
    }
    del.textContent = deleting ? "Press again to delete" : "Delete song";
    del.hidden = !total;
  }

  /** The button under the sections; pressed, what it can add: a new section, or a copy of one of these */
  function addHtml(labels: readonly string[], total: number): string {
    const add = `<button type="button" class="seAdd${choosing ? " on" : ""}" data-do="add" aria-expanded="${choosing}">+ Section</button>`;
    if (!choosing) return `<div class="seAddRow">${add}</div>`;
    const repeats = sections.map((chords, s) => {
      if (!chords.length || labels.indexOf(labels[s]) !== s) return "";
      const start = chords.slice(0, REPEAT_PREVIEW).map(c => songChordHtml(songPrompt(c)));
      return (
        `<button type="button" class="seRepeat" data-repeat="${s}"${total + chords.length > CHORDS_MAX ? " disabled" : ""}>` +
        `<b>Repeat ${labels[s]}</b> <span>${start.join(" ")}${chords.length > REPEAT_PREVIEW ? " …" : ""}</span></button>`
      );
    });
    return (
      `<div class="seAddRow">${add}<button type="button" class="seRepeat" data-do="new"><b>New section</b></button>` +
      `${repeats.join("")}</div>`
    );
  }

  function save() {
    song = { ...song!, sections: sections.filter(chords => chords.length) };
    on.change(song);
  }
  /** Changes the sections, and what's picked or being added with them */
  function setSections(next: readonly SongSection[], at: { target?: number; picked?: typeof picked } = {}) {
    undo.push(sections);
    show(next, at);
    save();
  }
  function show(next: readonly SongSection[], at: { target?: number; picked?: typeof picked }) {
    sections = next.length ? next : [[]];
    target = Math.min(at.target ?? target, sections.length - 1);
    picked = at.picked ?? null;
    root = added = null;
  }
  const withChords = (s: number, chords: SongSection) => sections.map((was, i) => (i === s ? chords : was));

  function change(at: { s: number; c: number }, by: Partial<SongChord>) {
    const chords = sections[at.s].map((was, i) => {
      if (i !== at.c) return was;
      const { root, type, inversion } = { ...was, ...by };
      return songChord(root, type, inversion);
    });
    const stays = { picked, added };
    setSections(withChords(at.s, chords), { picked });
    added = stays.added;
  }
  function removeSection(s: number) {
    setSections(
      sections.filter((_, i) => i !== s),
      { target: target > s ? target - 1 : target },
    );
  }
  function repeat(s: number) {
    const label = sectionLabels(sections)[s];
    if (sections.flat().length + sections[s].length > CHORDS_MAX) return;
    // In place of a new section nothing was added to
    const kept = sections.filter(chords => chords.length);
    setSections([...kept, sections[s]], { target: kept.length });
    note = `Repeated ${label} at the end`;
  }
  function move(from: number, before: number) {
    const next = moveSection(sections, from, before);
    // Dropped where it was
    if (next.every((chords, i) => chords === sections[i])) return;
    setSections(next, { target: before > from ? before - 1 : before });
  }

  function act(what: string) {
    if (what === "add") choosing = !choosing;
    else if (what === "new") {
      // One that's still empty will do
      const empty = sections.findIndex(chords => !chords.length);
      if (empty < 0) setSections([...sections, []], { target: sections.length });
      else show(sections, { target: empty });
    } else if (what === "undo") {
      const was = undo.pop();
      if (!was) return;
      show(was, {});
      save();
    } else if (picked) {
      const { s, c } = picked,
        chords = sections[s];
      if (what === "split") setSections(splitSection(sections, s, c), { target: s + 1, picked: { s: s + 1, c: 0 } });
      else if (what === "join")
        setSections(joinSection(sections, s), { target: s - 1, picked: { s: s - 1, c: sections[s - 1].length } });
      else if (what === "duplicate")
        // The copy is what's picked, ready to be changed: this is also how to put a chord in between
        setSections(withChords(s, [...chords.slice(0, c + 1), ...chords.slice(c)]), { picked: { s, c: c + 1 } });
      else if (what === "remove") {
        if (chords.length === 1) removeSection(s);
        else
          setSections(
            withChords(
              s,
              chords.filter((_, i) => i !== c),
            ),
          );
      }
    }
  }

  /** Draws the chords again where they were scrolled to, with what's picked or being added to in view */
  function redraw(showing = ".seChord.on") {
    const top = strip.scrollTop;
    render();
    strip.scrollTop = top;
    strip.querySelector(showing)?.scrollIntoView({ block: "nearest" });
  }

  // Dragging a section by its handle: it follows the pointer, a line shows where it would go, and the button under
  // the sections lights up when letting go there would repeat it
  let drag: {
    from: number;
    pointer: number;
    y: number;
    startY: number;
    startTop: number;
    maxTop: number;
    frame: number;
  } | null = null;
  const rows = () => [...strip.querySelectorAll<HTMLElement>(".seSection")];
  /** Where it would go if let go now: before a section (their number: after the last), or on the button */
  function dropPlace({ from, y }: { from: number; y: number }): number | "repeat" {
    const over = strip.querySelector(".seAdd")?.getBoundingClientRect();
    if (over && y >= over.top && y <= over.bottom) return "repeat";
    const past = rows().filter((row, i) => {
      const box = row.getBoundingClientRect();
      return i !== from && y > box.top + box.height / 2;
    }).length;
    return past > from ? past + 1 : past;
  }
  function dragTo() {
    if (!drag) return;
    const box = strip.getBoundingClientRect();
    const edge = drag.y < box.top + DRAG_EDGE ? -1 : drag.y > box.bottom - DRAG_EDGE ? 1 : 0;
    // No further than the list goes: the section being dragged can stick out below it
    if (edge) strip.scrollTop = Math.min(strip.scrollTop + edge * DRAG_SCROLL, drag.maxTop);
    const all = rows();
    all[drag.from].style.transform = `translateY(${drag.y - drag.startY + strip.scrollTop - drag.startTop}px)`;
    const place = dropPlace(drag);
    const still = place === drag.from;
    all.forEach((row, i) => {
      row.classList.toggle("dropBefore", !still && place === i);
      row.classList.toggle("dropAfter", place === all.length && !still && i === all.length - 1);
    });
    strip.querySelector(".seAdd")?.classList.toggle("dropOn", place === "repeat");
    drag.frame = requestAnimationFrame(dragTo);
  }
  function endDrag(drop: boolean) {
    if (!drag) return;
    const { from, frame } = drag,
      place = dropPlace(drag);
    cancelAnimationFrame(frame);
    drag = null;
    if (drop) {
      note = "";
      choosing = false;
      if (place !== "repeat") move(from, place);
      else if (sections[from].length) repeat(from);
    }
    redraw();
  }
  strip.addEventListener("pointerdown", e => {
    const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-handle]");
    if (!handle || drag || e.button) return;
    handle.setPointerCapture(e.pointerId);
    const from = Number(handle.dataset.handle);
    drag = {
      from,
      pointer: e.pointerId,
      y: e.clientY,
      startY: e.clientY,
      startTop: strip.scrollTop,
      maxTop: strip.scrollHeight - strip.clientHeight,
      frame: 0,
    };
    rows()[from].classList.add("dragging");
    dragTo();
  });
  strip.addEventListener("pointermove", e => {
    if (drag?.pointer === e.pointerId) drag.y = e.clientY;
  });
  strip.addEventListener("pointerup", e => {
    if (drag?.pointer === e.pointerId) endDrag(true);
  });
  strip.addEventListener("pointercancel", e => {
    if (drag?.pointer === e.pointerId) endDrag(false);
  });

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
    const d = b.dataset;
    if (d.handle) return; // a drag, already dealt with
    deleting = false;
    note = "";
    if (d.do !== "add") choosing = false;
    if (!d.inversion) added = null;
    if (d.chord) {
      const s = Number(d.section),
        c = Number(d.chord);
      target = s;
      // Adding to another section keeps the root picked
      if (d.chord !== "next") root = null;
      picked = d.chord === "next" || (picked?.s === s && picked.c === c) ? null : { s, c };
    } else if (d.root) {
      if (picked) change(picked, { root: d.root });
      else root = d.root;
    } else if (d.type) {
      if (picked) change(picked, { type: d.type });
      else if (root) {
        setSections(withChords(target, [...sections[target], { root, type: d.type }]));
        added = { s: target, c: sections[target].length - 1 };
      }
    } else if (d.inversion) {
      const at = picked ?? added,
        n = Number(d.inversion);
      if (at) change(at, { inversion: n < 0 ? undefined : n });
    } else if (d.drop) removeSection(Number(d.drop));
    else if (d.repeat) repeat(Number(d.repeat));
    else if (d.do) act(d.do);
    redraw(choosing ? ".seAddRow" : undefined);
  });
  name.addEventListener("input", () => {
    if (!song) return;
    song = { ...song, name: name.value.trim() };
    on.change(song);
  });
  // Says what key the chords are in; it doesn't change them (the header's key picker transposes)
  key.addEventListener("change", () => {
    if (!song) return;
    const { key: _, ...rest } = song;
    song = key.value ? { ...rest, key: key.value } : rest;
    on.change(song);
  });
  dialog.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target === name) name.blur();
    // Typing and pressing buttons here plays no notes; Space presses the button rather than the pedal
    e.stopPropagation();
    const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-handle]");
    if (!handle || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = Number(handle.dataset.handle),
      to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (drag || to < 0 || to >= sections.length) return;
    move(from, to > from ? to + 1 : to);
    redraw(`[data-handle="${to}"]`);
    strip.querySelector<HTMLElement>(`[data-handle="${to}"]`)?.focus();
  });
  dialog.addEventListener("close", () => {
    (document.activeElement as HTMLElement | null)?.blur();
    // A song left without chords is nothing to keep
    if (drag) cancelAnimationFrame(drag.frame);
    drag = null;
    if (song && !song.sections.length) on.remove(song);
    song = null;
  });

  return {
    open(s) {
      song = s;
      sections = s.sections.length ? s.sections : [[]];
      target = sections.length - 1;
      picked = added = root = null;
      choosing = false;
      undo = [];
      note = "";
      deleting = false;
      name.value = s.name;
      key.value = s.key ?? "";
      render();
      dialog.showModal();
      if (s.name) name.blur();
      else name.focus();
    },
    isOpen: () => dialog.open,
  };
}
