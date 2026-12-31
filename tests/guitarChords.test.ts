// The guitar chord page: every shape sounds its chord in standard tuning, root lowest, and can be fingered.
import { describe, expect, it } from "vitest";
import { chordsInKey } from "../src/reference/chordShapes";
import { MAJOR_KEYS, MINOR_KEYS } from "../src/reference/diatonicChords";
import { GUITAR_CHORDS, GUITAR_SHAPES, guitarChord } from "../src/reference/guitarChords";
import { chordFormula } from "../src/theory/chordFormula";
import { SHARP } from "../src/theory/spelling";
import { chordDiagramSvg, FRETS_SHOWN } from "../src/views/fretboard";

const all = Object.entries(GUITAR_SHAPES).flatMap(([type, shapes]) =>
  shapes.map((shape, pc) => ({ type, pc, shape, ...guitarChord(type, SHARP[pc]) })),
);

describe("guitar shapes", () => {
  it("has every chord type on all twelve roots", () => {
    for (const [type, shapes] of Object.entries(GUITAR_SHAPES)) expect(shapes, type).toHaveLength(12);
    for (const { shape } of all) expect(shape).toMatch(/^[\dx]{6} [0-4]{6}$/);
  });

  it("sounds only the chord's notes, all of them but an optional fifth, with the root lowest", () => {
    // Worked out here from the open strings E2 A2 D3 G3 B3 E4, apart from the page's own spelling
    for (const { type, pc, shape, symbol } of all) {
      const name = `${symbol} ${shape}`;
      const sounded = [40, 45, 50, 55, 59, 64].flatMap((open, i) => (shape[i] === "x" ? [] : open + Number(shape[i])));
      expect(Math.min(...sounded) % 12, `${name}: bass`).toBe(pc);
      const pcs = new Set(sounded.map(n => n % 12));
      const tones = chordFormula(type).map(t => ({ pc: (t.semitones + pc) % 12, optional: t.optional }));
      for (const s of pcs)
        expect(
          tones.map(t => t.pc),
          `${name}: stray ${s}`,
        ).toContain(s);
      for (const t of tones) if (!t.optional) expect(pcs.has(t.pc), `${name}: missing ${t.pc}`).toBe(true);
    }
  });

  it("can be fingered: a finger for each fretted string, one fret per finger, higher fingers no lower", () => {
    for (const { symbol, shape, strings } of all) {
      const name = `${symbol} ${shape}`;
      for (const s of strings) expect(s.finger > 0, name).toBe((s.fret ?? 0) > 0);
      const fretted = strings.flatMap((s, string) => (s.fret ? [{ string, fret: s.fret, finger: s.finger }] : []));
      for (const a of fretted)
        for (const b of fretted) {
          if (a.finger === b.finger) expect(a.fret, name).toBe(b.fret);
          if (a.finger < b.finger) expect(a.fret, name).toBeLessThanOrEqual(b.fret);
        }
      // A bar can't cross a string that has to ring open or at a lower fret
      for (const finger of [1, 2, 3, 4]) {
        const on = fretted.filter(s => s.finger === finger);
        if (on.length > 1)
          for (let i = on[0].string; i <= on[on.length - 1].string; i++)
            expect(strings[i].fret, name).toBeGreaterThanOrEqual(on[0].fret);
      }
      const frets = fretted.map(s => s.fret);
      expect(Math.max(...frets) - Math.min(...frets), name).toBeLessThan(FRETS_SHOWN);
    }
  });

  it("names chords and their notes in the app's spelling", () => {
    const notes = (type: string, root: string) => {
      const c = guitarChord(type, root);
      return `${c.symbol}: ${c.strings.map(s => s.note || "x").join(" ")}`;
    };
    expect(notes("M", "C")).toBe("C: x C E G C E");
    expect(notes("M", "Bb")).toBe("B♭: x B♭ F B♭ D F");
    expect(notes("5", "E")).toBe("E5: E B E x x x");
  });
});

describe("the page and its diagrams", () => {
  it("has a diagram per chord, tagged for the root picker", () => {
    const html = GUITAR_CHORDS.sections.find(s => s.id === "by-type")!.html;
    expect(html.match(/<svg class="fretboard"/g)).toHaveLength(all.length);
    expect(html.match(/data-key="7"/g)).toHaveLength(Object.keys(GUITAR_SHAPES).length);
    expect(html).not.toContain("?");
  });
  it("has a shape for every chord of every key", () => {
    for (const key of [...MAJOR_KEYS, ...MINOR_KEYS.map(k => `${k}m`)]) {
      const html = GUITAR_CHORDS.detail!(key);
      const { triads, sevenths } = chordsInKey(key);
      expect(html.match(/<svg/g)).toHaveLength(triads.length + sevenths.length);
      expect(html).not.toContain("?");
    }
  });
  it("crosses out strings that aren't played", () => {
    const svg = chordDiagramSvg(guitarChord("M", "D").strings, "D");
    expect(svg.match(/class="muted"/g)).toHaveLength(2);
    expect(svg.match(/class="open/g)).toHaveLength(1);
    expect(svg.match(/class="note/g)).toHaveLength(4);
  });
});
