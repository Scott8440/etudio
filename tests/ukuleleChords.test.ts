// The ukulele chord page: every shape sounds its chord in the tuner's standard tuning, and can be fingered.
import { describe, expect, it } from "vitest";
import { chordsInKey } from "../src/reference/chordShapes";
import { UKULELE_CHORDS, UKULELE_SHAPES, ukuleleChord } from "../src/reference/ukuleleChords";
import { DIATONIC_CHORDS, MAJOR_KEYS, MINOR_KEYS } from "../src/reference/diatonicChords";
import { chordFormula } from "../src/theory/chordFormula";
import { SHARP } from "../src/theory/spelling";
import { chordDiagramSvg, FRETS_SHOWN } from "../src/views/fretboard";

const all = Object.entries(UKULELE_SHAPES).flatMap(([type, shapes]) =>
  shapes.map((shape, pc) => ({ type, pc, shape, ...ukuleleChord(type, SHARP[pc]) })),
);

describe("ukulele shapes", () => {
  it("has every chord type on all twelve roots", () => {
    for (const [type, shapes] of Object.entries(UKULELE_SHAPES)) expect(shapes, type).toHaveLength(12);
    for (const { shape } of all) expect(shape).toMatch(/^\d{4} [0-4]{4}$/);
  });

  it("sounds only the chord's notes, and all of them but an optional fifth", () => {
    // Worked out here from the open strings G4 C4 E4 A4, apart from the page's own spelling
    for (const { type, pc, shape, symbol } of all) {
      const sounded = new Set([67, 60, 64, 69].map((open, i) => (open + Number(shape[i])) % 12));
      const tones = chordFormula(type).map(t => ({ pc: (t.semitones + pc) % 12, optional: t.optional }));
      for (const s of sounded)
        expect(
          tones.some(t => t.pc === s),
          `${symbol} ${shape}: stray ${s}`,
        ).toBe(true);
      for (const t of tones)
        if (!t.optional) expect(sounded.has(t.pc), `${symbol} ${shape}: missing ${t.pc}`).toBe(true);
    }
  });

  it("can be fingered: a finger for each fretted string, one fret per finger, higher fingers no lower", () => {
    for (const { symbol, shape, strings } of all) {
      for (const s of strings) expect(s.finger > 0, `${symbol} ${shape}`).toBe(s.fret !== 0);
      for (const a of strings)
        for (const b of strings) {
          if (!a.finger || !b.finger) continue;
          if (a.finger === b.finger) expect(a.fret, `${symbol} ${shape}`).toBe(b.fret);
          if (a.finger < b.finger) expect(a.fret, `${symbol} ${shape}`).toBeLessThanOrEqual(b.fret!);
        }
      // A bar can't cross a string that has to ring open or at a lower fret
      for (const finger of [1, 2, 3, 4]) {
        const on = strings.flatMap((s, i) => (s.finger === finger ? [i] : []));
        if (on.length > 1)
          for (let i = on[0]; i <= on[on.length - 1]; i++)
            expect(strings[i].fret, `${symbol} ${shape}`).toBeGreaterThanOrEqual(strings[on[0]].fret!);
      }
      const frets = strings.flatMap(s => s.fret || []);
      if (frets.length) expect(Math.max(...frets) - Math.min(...frets), symbol).toBeLessThan(FRETS_SHOWN);
    }
  });

  it("names chords and their notes in the app's spelling", () => {
    const notes = (type: string, root: string) => {
      const c = ukuleleChord(type, root);
      return `${c.symbol}: ${c.strings.map(s => s.note).join(" ")}`;
    };
    expect(notes("M", "C")).toBe("C: G C E C");
    expect(notes("M", "Eb")).toBe("E♭: G E♭ G B♭");
    expect(notes("m", "F#")).toBe("F♯m: A C♯ F♯ A");
    expect(notes("7", "G")).toBe("G7: G D F B");
    expect(ukuleleChord("M", "C").strings.map(s => s.root)).toEqual([false, true, false, true]);
  });
});

describe("chords in a key", () => {
  it("are the diatonic chords page's, in every major and minor key", () => {
    const section = (id: string) => DIATONIC_CHORDS.sections.find(s => s.id === id)!.html;
    const rows = (id: string) =>
      [...section(id).matchAll(/<tr[^>]*><td class="sym">.*?<\/td>(.*?)<\/tr>/g)].map(m =>
        [...m[1].matchAll(/<td>(.*?)<\/td>/g)].map(c => c[1]),
      );
    const names = (key: string, size: "triads" | "sevenths") =>
      chordsInKey(key)[size].map(c => ukuleleChord(c.type, c.root).symbol);
    for (const size of ["triads", "sevenths"] as const) {
      expect(MAJOR_KEYS.map(k => names(k, size))).toEqual(rows(`major-${size}`));
      expect(MINOR_KEYS.map(k => names(`${k}m`, size))).toEqual(rows(`minor-${size}`));
    }
  });
  it("come first on the page, C major until another key is picked", () => {
    const [first, second] = UKULELE_CHORDS.sections;
    expect([first.id, second.id]).toEqual(["in-key", "by-type"]);
    const captions = (html: string) =>
      [...html.matchAll(/<figcaption>(.*?)<\/figcaption>/g)].map(m => m[1].replace(/<[^>]*>/g, " ").trim());
    expect(captions(first.html).slice(0, 7)).toEqual(["I C", "ii Dm", "iii Em", "IV F", "V G", "vi Am", "vii° Bdim"]);
    expect(first.html).toContain(UKULELE_CHORDS.detail!("C"));
    expect(captions(UKULELE_CHORDS.detail!("Am"))).toContain("iiø7 Bm7♭5");
    // Every note in every key is spelled from its chord
    for (const key of [...MAJOR_KEYS, ...MINOR_KEYS.map(k => `${k}m`)]) {
      expect(first.html).toContain(`<option value="${key}">`);
      expect(UKULELE_CHORDS.detail!(key)).not.toContain("?");
    }
  });
});

describe("the page and its diagrams", () => {
  it("has a diagram per chord, tagged for the root picker", () => {
    const html = UKULELE_CHORDS.sections.find(s => s.id === "by-type")!.html;
    expect(html.match(/<svg class="fretboard"/g)).toHaveLength(all.length);
    expect(html.match(/data-key="7"/g)).toHaveLength(Object.keys(UKULELE_SHAPES).length);
    expect(html.match(/<option/g)).toHaveLength(13);
    expect(html).not.toContain("?");
  });
  it("starts from the nut when it can, else says which fret, and draws a bar", () => {
    const svg = (type: string, root: string) => chordDiagramSvg(ukuleleChord(type, root).strings, "x");
    expect(svg("M", "C")).toContain('class="nut"');
    expect(svg("M", "C")).not.toContain('class="bar"');
    expect(svg("M", "Ab")).not.toContain('class="nut"');
    expect(svg("M", "Ab")).toMatch(/class="fretNumber"[^>]*>3</);
    expect(svg("M", "Ab").match(/class="bar"/g)).toHaveLength(1);
  });
  it("escapes what it writes", () => {
    const svg = chordDiagramSvg([{ fret: 0, finger: 0, note: "<b>", root: false }], '"x"');
    expect(svg).toContain("&lt;b&gt;");
    expect(svg).toContain('aria-label="&quot;x&quot;"');
  });
});
