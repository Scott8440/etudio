// The ukulele chord page: every shape sounds its chord in the tuner's standard tuning, and can be fingered.
import { describe, expect, it } from "vitest";
import { UKULELE_CHORDS, UKULELE_SHAPES, ukuleleChord } from "../src/reference/ukuleleChords";
import { chordFormula } from "../src/theory/chordFormula";
import { chordDiagramSvg, FRETS_SHOWN } from "../src/views/fretboard";

const all = Object.entries(UKULELE_SHAPES).flatMap(([type, shapes]) =>
  shapes.map((shape, pc) => ({ type, pc, shape, ...ukuleleChord(type, pc) })),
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
      for (const s of strings) expect(s.finger > 0, `${symbol} ${shape}`).toBe(s.fret > 0);
      for (const a of strings)
        for (const b of strings) {
          if (!a.finger || !b.finger) continue;
          if (a.finger === b.finger) expect(a.fret, `${symbol} ${shape}`).toBe(b.fret);
          if (a.finger < b.finger) expect(a.fret, `${symbol} ${shape}`).toBeLessThanOrEqual(b.fret);
        }
      // A bar can't cross a string that has to ring open or at a lower fret
      for (const finger of [1, 2, 3, 4]) {
        const on = strings.flatMap((s, i) => (s.finger === finger ? [i] : []));
        if (on.length > 1)
          for (let i = on[0]; i <= on[on.length - 1]; i++)
            expect(strings[i].fret, `${symbol} ${shape}`).toBeGreaterThanOrEqual(strings[on[0]].fret);
      }
      const frets = strings.map(s => s.fret).filter(Boolean);
      if (frets.length) expect(Math.max(...frets) - Math.min(...frets), symbol).toBeLessThan(FRETS_SHOWN);
    }
  });

  it("names chords and their notes in the app's spelling", () => {
    const notes = (type: string, pc: number) => {
      const c = ukuleleChord(type, pc);
      return `${c.symbol}: ${c.strings.map(s => s.note).join(" ")}`;
    };
    expect(notes("M", 0)).toBe("C: G C E C");
    expect(notes("M", 3)).toBe("E♭: G E♭ G B♭");
    expect(notes("m", 6)).toBe("F♯m: A C♯ F♯ A");
    expect(notes("7", 7)).toBe("G7: G D F B");
    expect(ukuleleChord("M", 0).strings.map(s => s.root)).toEqual([false, true, false, true]);
  });
});

describe("the page and its diagrams", () => {
  it("has a diagram per chord, tagged for the root picker", () => {
    const html = UKULELE_CHORDS.sections.map(s => s.html).join("");
    expect(html.match(/<svg class="fretboard"/g)).toHaveLength(all.length);
    expect(html.match(/data-key="7"/g)).toHaveLength(UKULELE_CHORDS.sections.length);
    expect(UKULELE_CHORDS.intro!.match(/<option/g)).toHaveLength(13);
    expect(html).not.toContain("?");
  });
  it("starts from the nut when it can, else says which fret, and draws a bar", () => {
    const svg = (type: string, pc: number) => chordDiagramSvg(ukuleleChord(type, pc).strings, "x");
    expect(svg("M", 0)).toContain('class="nut"');
    expect(svg("M", 0)).not.toContain('class="bar"');
    expect(svg("M", 8)).not.toContain('class="nut"');
    expect(svg("M", 8)).toMatch(/class="fretNumber"[^>]*>3</);
    expect(svg("M", 8).match(/class="bar"/g)).toHaveLength(1);
  });
  it("escapes what it writes", () => {
    const svg = chordDiagramSvg([{ fret: 0, finger: 0, note: "<b>", root: false }], '"x"');
    expect(svg).toContain("&lt;b&gt;");
    expect(svg).toContain('aria-label="&quot;x&quot;"');
  });
});
