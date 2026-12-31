// The guitar scale page: the positions hold every note of the scale in reach, the known patterns and their chords.
import { describe, expect, it } from "vitest";
import { Scale } from "tonal";
import {
  GUITAR_SCALES,
  GUITAR_SCALES_PAGE,
  guitarScale,
  LAST_FRET,
  type Position,
} from "../src/reference/guitarScales";
import { neckSvg } from "../src/views/fretboard";

const OPEN = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
const scales = GUITAR_SCALES.flatMap(g => g.scales);
const all = scales.flatMap(s => Array.from({ length: 12 }, (_, pc) => ({ s, pc, ...guitarScale(s.id, pc) })));
const pitches = (p: Pick<Position, "notes">) => p.notes.map(n => OPEN[n.string] + n.fret).sort((a, b) => a - b);
/** Frets string by string, low E first: "8 10 | 7 8 10 | …" */
const frets = (p: Position) =>
  OPEN.map((_, i) =>
    p.notes
      .filter(n => n.string === i)
      .map(n => n.fret)
      .join(" "),
  ).join(" | ");
const shape = (id: string, pc: number, name: string) =>
  frets(guitarScale(id, pc).positions.find(p => p.shape === name)!);

describe("guitar scales", () => {
  it("mark every note of the scale on the neck, and no other", () => {
    for (const { s, pc, title, notes } of all) {
      const chromas = Scale.get(`C ${s.type}`).chroma;
      const expected = OPEN.flatMap(open =>
        Array.from({ length: LAST_FRET + 1 }, (_, f) => open + f).filter(m => chromas[(m - pc + 12) % 12] === "1"),
      );
      expect(pitches({ notes }), title).toEqual(expected.sort((a, b) => a - b));
      for (const n of notes) expect(n.root, title).toBe((OPEN[n.string] + n.fret - pc) % 12 === 0);
    }
  });

  it("have five positions of at most five frets, each running up the scale with nothing skipped or repeated", () => {
    for (const { s, pc, title, positions } of all) {
      const chromas = Scale.get(`C ${s.type}`).chroma;
      expect(positions, title).toHaveLength(5);
      for (const p of positions) {
        expect(p.high - p.low, title).toBeLessThanOrEqual(4);
        expect(p.low).toBeGreaterThanOrEqual(0);
        expect(p.high).toBeLessThanOrEqual(LAST_FRET);
        const played = pitches(p);
        const run = Array.from({ length: played[played.length - 1] - played[0] + 1 }, (_, i) => played[0] + i);
        expect(played, `${title} ${p.shape}`).toEqual(run.filter(m => chromas[(m - pc + 12) % 12] === "1"));
      }
    }
  });

  it("cover the neck between them: every note is in some position, there or an octave away", () => {
    for (const { title, notes, positions } of all) {
      const covered = new Set(positions.flatMap(p => p.notes.map(n => `${n.string} ${n.fret % 12}`)));
      for (const n of notes)
        expect(covered.has(`${n.string} ${n.fret % 12}`), `${title} ${n.string}/${n.fret}`).toBe(true);
    }
  });

  it("are the usual patterns", () => {
    // G major
    expect(shape("major", 7, "E")).toBe("3 5 | 2 3 5 | 2 4 5 | 2 4 5 | 3 5 | 2 3 5");
    expect(shape("major", 7, "C")).toBe("7 8 10 | 7 9 10 | 7 9 10 | 7 9 | 7 8 10 | 7 8 10");
    // A minor pentatonic's five boxes, and the blues scale's first
    expect(shape("minor-pentatonic", 9, "E")).toBe("5 8 | 5 7 | 5 7 | 5 7 | 5 8 | 5 8");
    expect(shape("minor-pentatonic", 9, "D")).toBe("8 10 | 7 10 | 7 10 | 7 9 | 8 10 | 8 10");
    expect(shape("minor-pentatonic", 9, "C")).toBe("10 12 | 10 12 | 10 12 | 9 12 | 10 13 | 10 12");
    expect(shape("minor-pentatonic", 9, "A")).toBe("0 3 | 0 3 | 0 2 | 0 2 | 1 3 | 0 3");
    expect(shape("minor-pentatonic", 9, "G")).toBe("3 5 | 3 5 | 2 5 | 2 5 | 3 5 | 3 5");
    expect(shape("blues", 9, "E")).toBe("5 8 | 5 6 7 | 5 7 | 5 7 8 | 5 8 | 5 8");
    // Open position where nothing falls below the nut
    expect(shape("minor-pentatonic", 4, "E")).toBe("0 3 | 0 2 | 0 2 | 0 2 | 0 3 | 0 3");
  });

  it("hold the tonic chord in the open shape they're named after", () => {
    // Open chords as [string, fret], and the root's pitch class
    const CHORDS = {
      major: { C: "x32010", A: "x02220", G: "320003", E: "022100", D: "xx0232" },
      minor: { C: "x310xx", A: "x02210", G: "3100xx", E: "022000", D: "xx0231" },
    };
    const ROOTS = { C: 0, A: 9, G: 7, E: 4, D: 2 };
    for (const { s, pc, title, positions } of all) {
      if (s.chord === "diminished") continue;
      for (const p of positions) {
        const up = pc - ROOTS[p.shape] + 12;
        const held = new Set(p.notes.map(n => `${n.string} ${n.fret % 12}`));
        [...CHORDS[s.chord][p.shape]].forEach((f, i) => {
          if (f !== "x")
            expect(held.has(`${i} ${(Number(f) + up) % 12}`), `${title} ${p.shape} string ${i}`).toBe(true);
        });
      }
    }
  });

  it("start with the position whose lowest note is the root on the low E string, then go up the neck", () => {
    for (const { pc, title, positions } of all) {
      const [first] = positions;
      const low = first.notes.reduce((a, b) => (OPEN[b.string] + b.fret < OPEN[a.string] + a.fret ? b : a));
      expect([low.string, low.fret, low.root], title).toEqual([0, (pc + 8) % 12, true]);
      expect(positions.map(p => p.shape).join(""), title).toBe("EDCAG");
      // Never past the 12th fret, so the order may come round to the nut once
      const lows = positions.map(p => p.low);
      expect(lows.filter((l, i) => i > 0 && l < lows[i - 1]).length, title).toBeLessThanOrEqual(1);
    }
    expect(shape("major", 4, "E")).toBe("0 2 4 | 0 2 4 | 1 2 4 | 1 2 | 0 2 4 | 0 2 4");
  });

  it("have a mode's positions the same as its parent major scale's", () => {
    // All but the first, which starts on the mode's own root
    const parent = guitarScale("major", 0).positions.map(frets);
    const modes = { "natural-minor": 9, dorian: 2, phrygian: 4, lydian: 5, mixolydian: 7, locrian: 11 };
    for (const [id, pc] of Object.entries(modes))
      for (const p of guitarScale(id, pc).positions.slice(1))
        // C major's own first position lacks the B below its root
        expect([...parent, "7 8 10 | 7 8 10 | 7 9 10 | 7 9 10 | 8 10 | 7 8 10"], id).toContain(frets(p));
  });

  it("spell the root with the fewest accidentals", () => {
    const title = (id: string, pc: number) => guitarScale(id, pc).title;
    expect(title("major", 1)).toBe("D♭ major");
    expect(title("natural-minor", 1)).toBe("C♯ natural minor");
    expect(title("blues", 10)).toBe("B♭ blues");
    expect(title("phrygian", 8)).toBe("G♯ Phrygian");
    expect(title("lydian", 1)).toBe("D♭ Lydian");
    expect(title("locrian", 3)).toBe("D♯ Locrian");
    // No double accidentals but in harmonic and melodic minor's raised notes and the blues' flat fifth
    for (const { s, title: t, tones } of all)
      if (!/harmonic|melodic|blues/.test(s.id))
        for (const tone of tones) expect(tone.note.length, `${t}: ${tone.note}`).toBeLessThanOrEqual(2);
  });
});

describe("the page and its diagrams", () => {
  it("opens on its pickers' first choices", () => {
    const html = GUITAR_SCALES_PAGE.sections[0].html;
    const first = [...html.matchAll(/<select data-fill>.*?<option value="([^"]*)"/g)].map(m => m[1]).join(" ");
    expect(html).toContain(GUITAR_SCALES_PAGE.detail!(first));
    expect(html.match(/<svg /g)).toHaveLength(6);
  });
  it("shows notes or degrees, and names the shapes but for a diminished chord", () => {
    const detail = GUITAR_SCALES_PAGE.detail!;
    expect(detail("9 minor-pentatonic degrees")).toContain(">♭3</text>");
    expect(detail("9 minor-pentatonic notes")).not.toContain(">♭3</text>");
    expect(detail("9 minor-pentatonic notes")).toContain("Em shape");
    expect(detail("11 locrian notes")).not.toContain(" shape<");
  });
  it("draws the nut only at the nut, and escapes what it writes", () => {
    const neck = (from: number) =>
      neckSvg({
        strings: ["<i>"],
        from,
        to: 5,
        notes: [{ string: 0, fret: 5, label: "<b>", root: true }],
        label: '"x"',
      });
    expect(neck(0)).toContain('class="nut"');
    expect(neck(1)).toContain('class="nut"');
    expect(neck(2)).not.toContain('class="nut"');
    expect(neck(0)).toContain("&lt;b&gt;");
    expect(neck(0)).toContain("&lt;i&gt;");
    expect(neck(0)).toContain('aria-label="&quot;x&quot;"');
  });
});
