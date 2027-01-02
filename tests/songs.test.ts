// Song practice: saved songs, judging chord by chord round and round, the wheel, and the mode against fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  currentSong,
  initialSong,
  joinSection,
  moveSection,
  playedKey,
  reduceSong,
  sanitizeSongs,
  sectionLabels,
  SONG_ROOT_ROWS,
  SONG_TYPE_GROUPS,
  songPrompts,
  splitSection,
  withSong,
  type Song,
  type SongSection,
  type SongState,
} from "../src/exercises/songs";
import { startSongPractice } from "../src/modes/songPractice";
import type { RecordBody } from "../src/progress/records";
import { createAppState, reduceApp } from "../src/state/app";
import { createStore } from "../src/state/store";
import { chromaOf, KEY_MAJORS, KEY_MINORS, requireTemplate } from "../src/theory";
import { songDisplay, type PracticeDisplay } from "../src/views/practice";

const song = (...chords: [string, string][]): Song => ({
  id: "s",
  name: "Test",
  sections: [chords.map(([root, type]) => ({ root, type }))],
});
/** Feeds each set of held keys in turn */
const play = (s: SongState, ...held: number[][]) =>
  held.reduce((t, notes) => reduceSong(t, { type: "held", notes }), s);
const C = [60, 64, 67],
  F = [60, 65, 69],
  G = [59, 62, 67];

describe("saved songs", () => {
  it("keeps good songs and drops what can't be used", () => {
    const good = song(["C", "M"], ["Db", "maj7"]);
    expect(sanitizeSongs([good])).toEqual([good]);
    expect(sanitizeSongs(null)).toEqual([]);
    expect(
      sanitizeSongs([
        good,
        good, // the same id again
        {
          id: "x",
          name: 3,
          chords: [{ root: "H", type: "M" }, { root: "C", type: "nope" }, null, { root: "C", type: "M" }],
        },
        { id: "empty", name: "", sections: [[], "junk"] },
        "junk",
      ]),
    ).toEqual([good, { id: "x", name: "", sections: [[{ root: "C", type: "M" }]] }]);
  });

  it("keeps an inversion the chord has, and drops one it doesn't", () => {
    const chords = (inversion: unknown, type = "M") =>
      sanitizeSongs([{ id: "i", name: "", chords: [{ root: "C", type, inversion }] }])[0].sections[0][0];
    expect(chords(0)).toEqual({ root: "C", type: "M", inversion: 0 });
    expect(chords(3)).toEqual({ root: "C", type: "M" });
    expect(chords(3, "7")).toEqual({ root: "C", type: "7", inversion: 3 });
    expect(chords("1")).toEqual({ root: "C", type: "M" });
    const a = { ...song(), sections: [[chords(0)]] };
    expect(withSong([a], { ...a, sections: [[chords(1)]] })[0].sections[0][0].inversion).toBe(1);
  });

  it("adds, replaces, and returns the same list when nothing changed", () => {
    const a = song(["C", "M"]),
      list = withSong([], a);
    expect(list).toEqual([a]);
    expect(withSong(list, { ...a, sections: [[...a.sections[0]]] })).toBe(list);
    expect(withSong(list, { ...a, name: "New" })[0].name).toBe("New");
  });

  const names = (sections: readonly SongSection[]) => sections.map(x => x.map(c => c.root).join("")).join(" ");
  const sections = (text: string): SongSection[] => text.split(" ").map(x => [...x].map(root => ({ root, type: "M" })));

  it("reads a song saved before there were sections as one, and keeps sections", () => {
    const [old] = sanitizeSongs([{ id: "o", name: "", chords: sections("CF")[0] }]);
    expect(names(old.sections)).toBe("CF");
    const s = { id: "o", name: "", sections: sections("CF GA") };
    expect(sanitizeSongs([s])).toEqual([s]);
    // Where the sections are cut is a change too
    expect(withSong([s], { ...s, sections: sections("CFG A") })[0].sections).toHaveLength(2);
    expect(names(withSong([s], { ...s, sections: sections("CFG A") })[0].sections)).toBe("CFG A");
  });

  it("splits, joins and moves sections", () => {
    expect(names(splitSection(sections("AB CDE"), 1, 1))).toBe("AB C DE");
    expect(names(joinSection(sections("AB C DE"), 1))).toBe("ABC DE");
    const abc = sections("A B C");
    expect([0, 1, 2, 3].map(to => names(moveSection(abc, 0, to)))).toEqual(["A B C", "A B C", "B A C", "B C A"]);
    expect([0, 1, 2, 3].map(to => names(moveSection(abc, 2, to)))).toEqual(["C A B", "A C B", "A B C", "A B C"]);
  });

  it("letters sections, a repeat having the same letter", () => {
    expect(sectionLabels([...sections("CF CF GA CF"), []])).toEqual(["A", "A", "B", "A", ""]);
  });

  it("the picked song falls back to the first", () => {
    const a = song(["C", "M"]);
    expect(currentSong([a], "gone")).toBe(a);
    expect(currentSong([], "s")).toBeNull();
  });

  it("offers only known chord types, each once", () => {
    const ids = SONG_TYPE_GROUPS.flatMap(g => g.types.map(t => t.id));
    ids.forEach(requireTemplate);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("judging", () => {
  const CFG = song(["C", "M"], ["F", "M"], ["G", "M"]);

  it("waits for each chord and goes round again", () => {
    let s = play(initialSong(CFG), C);
    expect(s.index).toBe(1);
    s = play(s, [], F, [], G);
    expect(s).toMatchObject({ index: 0, passes: 1, chordsAnswered: 3, chordsFirstTry: 3 });
  });

  it("stays on a chord played wrong, and says what to change", () => {
    const s = play(initialSong(CFG), [60, 63, 67], []);
    expect(s).toMatchObject({ index: 0, missed: true });
    expect(songDisplay(s, false).feedback).toContain("Replace E♭ with E");
    expect(play(s, C)).toMatchObject({ index: 1, chordsFirstTry: 0, attempt: null });
  });

  it("a hand landing late on the chord just played isn't an attempt at the next", () => {
    const s = play(initialSong(CFG), C, [36, ...C], [48, 36, ...C], []);
    expect(s).toMatchObject({ index: 1, missed: false });
    // The same when the next chord is the same one: it isn't played twice
    const twice = play(initialSong(song(["C", "M"], ["C", "M"], ["F", "M"])), C, [36, ...C]);
    expect(twice.index).toBe(1);
    expect(play(twice, [], C).index).toBe(2);
    // and it can be struck again with a finger still down
    expect(play(twice, [60], C).index).toBe(2);
  });

  it("letting go never plays a chord, but legato does", () => {
    const s = initialSong(song(["A", "m7"], ["C", "M"]));
    expect(play(s, [57, 60, 64, 67], C).index).toBe(1);
    expect(play(initialSong(CFG), C, [60], F).index).toBe(2);
  });

  it("a seventh chord's 5th may be left out", () => {
    expect(play(initialSong(song(["C", "7"], ["F", "M"])), [48, 64, 70]).index).toBe(1);
  });

  it("asks for a chord's inversion when it has one", () => {
    const inv = initialSong({
      id: "s",
      name: "",
      sections: [
        [
          { root: "C", type: "M", inversion: 1 },
          { root: "F", type: "M" },
        ],
      ],
    });
    expect(songDisplay(inv, false).sub).toContain("1st inversion");
    expect(songDisplay(inv, false).promptHtml).toContain("/E");
    const wrong = play(inv, C, []);
    expect(wrong).toMatchObject({ index: 0, missed: true });
    expect(songDisplay(wrong, false).feedback).toContain("Put E in the bass");
    // The right hand first, then the bass
    expect(play(inv, C, [52, ...C]).index).toBe(1);
  });

  it("numbers the chords in the song's key, whatever it's transposed to", () => {
    const s: Song = {
      ...song(["G", "maj7"], ["F", "M"], ["A", "m7b5"], ["D", "7"], ["C", "m"], ["F#", "dim"]),
      key: "G:major",
    };
    const shown = (key: string) => songPrompts(s, key).map(c => `${c.root} ${c.roman!.numeral}`);
    const numerals = ["Imaj7", "♭VII", "iiø7", "V7", "iv", "vii°"];
    expect(shown("G:major")).toEqual(["G", "F", "A", "D", "C", "F#"].map((r, i) => `${r} ${numerals[i]}`));
    expect(shown("Eb:major")).toEqual(["Eb", "Db", "F", "Bb", "Ab", "D"].map((r, i) => `${r} ${numerals[i]}`));
    expect(shown("B:major")).toEqual(["B", "A", "C#", "F#", "E", "A#"].map((r, i) => `${r} ${numerals[i]}`));
  });

  it("transposes every chord by the same amount, and never to double accidentals", () => {
    const roots = SONG_ROOT_ROWS.flat().filter(r => r !== null);
    for (const [mode, tonics] of [
      ["major", KEY_MAJORS],
      ["minor", KEY_MINORS],
    ] as const)
      for (const from of tonics)
        for (const to of tonics) {
          const s: Song = { ...song(...roots.map((r): [string, string] => [r, "M"])), key: `${from}:${mode}` };
          const by = chromaOf(to) - chromaOf(from);
          songPrompts(s, `${to}:${mode}`).forEach((c, i) => {
            expect((c.rootPc - chromaOf(roots[i]) - by + 24) % 12, `${roots[i]} ${from}>${to}`).toBe(0);
            expect(c.root.length).toBeLessThan(3);
            expect(c.roman!.numeral).toMatch(/^[♭♯]?[IV]+$/u);
          });
        }
  });

  it("a song written in flats is read in F# major as its own notes", () => {
    const s: Song = { ...song(["Gb", "M"], ["Cb", "M"], ["Bb", "m"]), key: "F#:major" };
    expect(songPrompts(s, "F#:major").map(c => `${c.root} ${c.roman!.numeral}`)).toEqual(["Gb I", "Cb IV", "Bb iii"]);
    expect(songPrompts(s, "G:major").map(c => c.root)).toEqual(["G", "C", "B"]);
  });

  it("is played only in keys of its own mode", () => {
    const s: Song = { ...song(["A", "m"]), key: "A:minor" };
    expect(playedKey(s, "D:minor")).toBe("D:minor");
    expect(playedKey(s, "D:major")).toBe("A:minor");
    expect(playedKey(song(["A", "m"]), "D:minor")).toBe("");
  });

  it("a one-chord song goes round on that chord", () => {
    expect(play(initialSong(song(["C", "M"])), C, [], C)).toMatchObject({ index: 0, passes: 2 });
  });
});

describe("the wheel", () => {
  it("has a line where a section starts, and a thick one where the song does", () => {
    const [c] = song(["C", "M"]).sections[0];
    const s = initialSong({ id: "s", name: "", sections: [[c, c], [c], [c, c]] });
    expect(s.starts).toEqual([0, 2, 3]);
    const lines = (index: number) =>
      [...songDisplay({ ...s, index }, false).promptHtml.matchAll(/class="(whSeam[^"]*)" data-place="(-?\d)"/g)].map(
        m => `${m[1]} ${m[2]}`,
      );
    expect(lines(1)).toEqual(["whSeam -1", "whSeam section 1", "whSeam section 2"]);
  });

  it("always has the chords before and after, wrapping round", () => {
    const html = songDisplay(initialSong(song(["C", "M"], ["F", "M"], ["Bb", "7"])), false).promptHtml;
    const at = (p: number) => html.match(new RegExp(`class="whItem[^"]*" data-place="${p}">(.*?)</div>`))![1];
    expect(at(-1)).toContain("♭");
    expect(at(0)).toContain("C");
    expect(at(1)).toContain("F");
    expect(html).not.toContain("turned");
    // The line where the song repeats is above its first chord, wherever that shows
    const seams = (h: string) => [...h.matchAll(/class="whSeam" data-place="(-?\d)"/g)].map(m => m[1]);
    expect(seams(html)).toEqual(["0"]);
    const long = song(["C", "M"], ["F", "M"], ["G", "M"], ["A", "m"], ["D", "m"], ["E", "m"]);
    expect(seams(songDisplay({ ...initialSong(long), index: 5 }, true).promptHtml)).toEqual(["1"]);
    expect(seams(songDisplay({ ...initialSong(long), index: 3 }, true).promptHtml)).toEqual([]);
  });
});

describe("the mode", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => setTimeout(f, 16));
    vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function start(...songs: Song[]) {
    const store = createStore(reduceApp, createAppState({ mode: "songs", songs }));
    const displays: PracticeDisplay[] = [];
    const records: RecordBody[] = [];
    let editing = false;
    const mode = startSongPractice({
      store,
      views: {
        staff: { render() {} },
        practice: { render: d => displays.push(d) },
        songEditor: { isOpen: () => editing },
      },
      recorder: { record: b => records.push(b), onRecorded: () => () => {} },
    });
    const send = (type: "noteOn" | "noteOff", note: number) =>
      store.dispatch({ type: "input", event: { type, note, velocity: 90, time: 0, source: "t", channel: 0 } });
    const chord = (notes: number[]) => {
      notes.forEach(n => send("noteOn", n));
      notes.forEach(n => send("noteOff", n));
    };
    return { store, mode, displays, records, chord, edit: (on: boolean) => (editing = on) };
  }
  const last = <T>(a: T[]) => a[a.length - 1];

  it("turns on each chord, and records each time through", () => {
    const t = start(song(["C", "M"], ["G", "M"]));
    t.chord(C);
    expect(last(t.displays).sub).toBe("Test · chord 2 of 2");
    expect(last(t.displays).promptHtml).toContain("turned");
    expect(t.displays).toHaveLength(2);
    t.chord(G);
    expect(t.records).toMatchObject([{ drill: "songs", prompt: "Test", outcome: "firstTry" }]);
    // Skipped all the way round: nothing played, nothing recorded
    t.mode.skip!();
    t.mode.skip!();
    expect(t.records).toHaveLength(1);
    t.mode.stop();
    const n = t.displays.length;
    t.chord(C);
    expect(t.displays).toHaveLength(n);
  });

  it("a song's key goes to the key picker, which then transposes what's played", () => {
    const inG: Song = { ...song(["G", "M"], ["C", "M"]), key: "G:major" };
    const t = start(inG, { ...song(["A", "m"]), id: "other", key: "A:minor" }, { ...song(["E", "M"]), id: "none" });
    const key = () => t.store.getState().settings.keyValue;
    expect(key()).toBe("G:major");
    t.store.dispatch({ type: "setKey", value: "C:major" });
    expect(last(t.displays).sub).toBe("Test in C major (from G) · chord 1 of 2");
    t.chord(C);
    expect(last(t.displays).sub).toContain("chord 2 of 2");
    // Saved as it was written, and renaming it keeps it transposed
    expect(t.store.getState().settings.songs[0]).toEqual(inG);
    t.store.dispatch({ type: "saveSong", song: { ...inG, name: "New" } });
    expect(last(t.displays).sub).toContain("New in C major");
    t.store.dispatch({ type: "setSong", id: "other" });
    expect(key()).toBe("A:minor");
    // A song without one leaves the picker alone
    t.store.dispatch({ type: "setSong", id: "none" });
    expect(key()).toBe("A:minor");
    expect(last(t.displays).sub).toBe("Test · chord 1 of 1");
    t.store.dispatch({ type: "setSong", id: "s" });
    expect(key()).toBe("G:major");
  });

  it("without songs says so; picks up a new song, and ignores notes while it's edited", () => {
    const t = start();
    expect(last(t.displays).sub).toContain("No songs yet");
    t.chord(C);
    t.store.dispatch({ type: "saveSong", song: song(["C", "M"], ["G", "M"]) });
    expect(last(t.displays).sub).toContain("chord 1 of 2");
    t.edit(true);
    t.chord(C);
    expect(last(t.displays).sub).toContain("chord 1 of 2");
    t.edit(false);
    t.chord(C);
    expect(last(t.displays).sub).toContain("chord 2 of 2");
    t.store.dispatch({ type: "deleteSong", id: "s" });
    expect(last(t.displays).sub).toContain("No songs yet");
  });
});
