// Ear training: prompts, options and judging.
import { describe, expect, it } from "vitest";
import {
  degreeName,
  degreeNote,
  initialMelody,
  makeEarPrompt,
  makeMelodyPrompt,
  DEGREE_EAR_LADDER,
  MELODY_EAR_LADDER,
  offeredDegrees,
  pickTonic,
  playedMelody,
  reduceMelody,
  sanitizeEarOptions,
  tonicMidi,
  type EarPrompt,
  type MelodyPrompt,
} from "../src/exercises/earTraining";
import { initialNotePractice, reduceNotePractice } from "../src/exercises/notePractice";
import { earDrillBody, melodyDrillBody } from "../src/progress/records";
import { createAppState } from "../src/state/app";
import { KEY_MAJORS } from "../src/theory";

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe("tonicMidi", () => {
  it("puts every tonic between F♯3 and F4", () => {
    for (const t of KEY_MAJORS) {
      const n = tonicMidi(t);
      expect(n).toBeGreaterThanOrEqual(54);
      expect(n).toBeLessThanOrEqual(65);
    }
    expect(tonicMidi("C")).toBe(60);
    expect(tonicMidi("F#")).toBe(54);
    expect(tonicMidi("F")).toBe(65);
  });
});

describe("makeEarPrompt", () => {
  it("plays the chosen degree above the tonic, in the chosen octave, spelled in the key", () => {
    // Each pick is two rng calls: the degree (of 1 and 5), then the octave
    expect(makeEarPrompt(seq(0.9, 0), "Eb", ["1", "5"])).toEqual({
      keyValue: "Eb:major",
      degree: "5",
      note: 70,
      pc: 10,
      name: "Bb",
    });
    expect(makeEarPrompt(seq(0.9, 0.9), "Eb", ["1", "5"])).toMatchObject({ degree: "5", note: 82 });
    expect(makeEarPrompt(seq(0), "Eb", ["1", "5"])).toMatchObject({ degree: "1", note: 63, name: "Eb" });
    expect(makeEarPrompt(seq(0), "D", ["7"])).toMatchObject({ degree: "7", note: 73, name: "C#" });
  });

  it("uses two octaves for every degree", () => {
    const notes = new Set<number>();
    let p: EarPrompt | undefined;
    for (let i = 0; i < 300; i++) {
      p = makeEarPrompt(Math.random, "C", ["1", "5"], p);
      notes.add(p.note);
    }
    expect([...notes].sort((a, b) => a - b)).toEqual([60, 67, 72, 79]);
  });

  it("only asks for the allowed degrees", () => {
    const seen = new Set<string>();
    let p: EarPrompt | undefined;
    for (let i = 0; i < 300; i++) {
      p = makeEarPrompt(Math.random, "G", ["1", "3", "5"], p);
      seen.add(p.degree);
    }
    expect([...seen].sort()).toEqual(["1", "3", "5"]);
  });

  it("never plays the same note twice in a row, but may repeat a degree in another octave", () => {
    const prev = makeEarPrompt(seq(0), "C", ["1", "5"]); // C4
    expect(makeEarPrompt(seq(0, 0, 0, 0.9), "C", ["1", "5"], prev)).toMatchObject({ degree: "1", note: 72 });
    expect(makeEarPrompt(seq(0, 0, 0.9, 0), "C", ["1", "5"], prev)).toMatchObject({ degree: "5", note: 67 });
    // A new key may start on the same degree and octave
    expect(makeEarPrompt(seq(0), "G", ["1", "5"], prev)).toMatchObject({ degree: "1", note: 55 });
  });
});

describe("pickTonic", () => {
  it("keeps a chosen tonic and picks a different random one", () => {
    expect(pickTonic(seq(0.5), "Ab")).toBe("Ab");
    expect(pickTonic(seq(0, 0.99), "random", "C")).toBe("B");
  });
});

describe("degreeName", () => {
  it("names every semitone above the tonic", () => {
    expect([0, 3, 6, 7, 10, 11, -1, 15].map(degreeName)).toEqual(["1", "b3", "#4", "5", "b7", "7", "7", "b3"]);
  });
});

describe("degreeNote", () => {
  it("gives the note a number key names above the tonic, and nothing for other keys", () => {
    expect(["1", "3", "5", "7"].map(d => degreeNote(62, d))).toEqual([62, 66, 69, 73]);
    expect(degreeNote(62, "8")).toBeNull();
    expect(degreeNote(62, "0")).toBeNull();
  });
});

describe("options", () => {
  it("start at the same defaults whether nothing or nonsense is saved", () => {
    const defaults = sanitizeEarOptions(undefined);
    expect(createAppState().settings.ear).toEqual(defaults);
    expect(sanitizeEarOptions({ tonic: "H", degrees: ["9"], melodyLength: 99 })).toEqual(defaults);
    expect(defaults.degrees.length).toBeGreaterThan(0);
  });

  it("keeps known degrees in scale order and rejects unknown tonics, lengths and sounds", () => {
    expect(
      sanitizeEarOptions({ tonic: "H", degrees: ["5", "3", "9", "1"], melodyLength: 7, melodySound: "organ" }),
    ).toMatchObject({ tonic: "random", degrees: ["1", "3", "5"], melodyLength: 3, melodySound: "piano" });
    expect(sanitizeEarOptions({ tonic: "F#", degrees: [], melodyLength: 5, melodySound: "simple" })).toMatchObject({
      tonic: "F#",
      degrees: ["1", "5"],
      melodyLength: 5,
      melodySound: "simple",
    });
  });

  it("start on the ladders (options saved before them too), keeping levels in range", () => {
    expect(sanitizeEarOptions({ degrees: ["1", "2"] })).toMatchObject({
      degrees: ["1", "2"],
      degreeLadder: true,
      degreeLevel: 0,
      melodyLadder: true,
      melodyLevel: 0,
    });
    const o = sanitizeEarOptions({ degreeLadder: false, degreeLevel: 99, melodyLadder: false, melodyLevel: 2.5 });
    expect(o).toMatchObject({ degreeLadder: false, degreeLevel: DEGREE_EAR_LADDER.levels.length - 1 });
    expect(o).toMatchObject({ melodyLadder: false, melodyLevel: 0 });
  });

  it("on a ladder its level sets the degrees (and a melody's length); free choice uses the player's own", () => {
    const o = sanitizeEarOptions({ degrees: ["1", "2", "6"], melodyLength: 8, degreeLevel: 1, melodyLevel: 3 });
    expect(offeredDegrees(o)).toEqual(["1", "3", "5"]);
    expect(playedMelody(o)).toEqual({ degrees: ["1", "2", "3", "4", "5"], length: 4 });
    const free = { ...o, degreeLadder: false, melodyLadder: false };
    expect(offeredDegrees(free)).toEqual(["1", "2", "6"]);
    expect(playedMelody(free)).toEqual({ degrees: ["1", "2", "6"], length: 8 });
  });

  it("ladders only add: each level asks at least what the one before did", () => {
    for (const levels of [
      DEGREE_EAR_LADDER.levels.map(l => ({ degrees: l.options.degrees, length: 0 })),
      MELODY_EAR_LADDER.levels.map(l => l.options),
    ]) {
      levels.slice(1).forEach((l, i) => {
        const before = levels[i];
        const more = l.degrees.length > before.degrees.length || l.length > before.length;
        expect(more).toBe(true);
        // Fewer notes only with more degrees
        if (l.length < before.length) expect(l.degrees.length).toBeGreaterThan(before.degrees.length);
      });
      expect(levels[levels.length - 1].degrees).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    }
    for (const l of [...DEGREE_EAR_LADDER.levels, ...MELODY_EAR_LADDER.levels])
      expect(sanitizeEarOptions({ degrees: l.options.degrees }).degrees).toEqual(l.options.degrees);
  });
});

describe("judging", () => {
  it("accepts the played note in any octave", () => {
    const p = makeEarPrompt(seq(0.9), "C", ["1", "5"]); // G4
    let s = reduceNotePractice(initialNotePractice(p), { type: "play", note: 64 });
    expect(s).toMatchObject({ status: "wrong", missed: true });
    s = reduceNotePractice(s, { type: "play", note: 43 });
    expect(s).toMatchObject({ status: "correct", answered: 1, firstTry: 0, prompt: { degree: "5" } });
  });
});

describe("makeMelodyPrompt", () => {
  it("starts on the root, then the given number of in-key notes from the allowed degrees", () => {
    for (let i = 0; i < 200; i++) {
      const m = makeMelodyPrompt(Math.random, "D", ["1", "3", "5"], 4);
      expect(m.keyValue).toBe("D:major");
      expect(m.notes[0]).toEqual({ degree: "1", note: 62, pc: 2, name: "D" });
      expect(m.notes).toHaveLength(5);
      for (const n of m.notes) {
        expect(["1", "3", "5"]).toContain(n.degree);
        expect(["D", "F#", "A"]).toContain(n.name);
        expect(n.pc).toBe(n.note % 12);
      }
    }
  });

  it("stays within the octave from the root up to the next root, and never repeats a note straight away", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const notes = makeMelodyPrompt(Math.random, "C", ["1", "2", "5", "7"], 8).notes.map(n => n.note);
      notes.forEach(n => seen.add(n));
      for (let j = 1; j < notes.length; j++) expect(notes[j]).not.toBe(notes[j - 1]);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([60, 62, 67, 71, 72]);
  });

  it("only uses the upper root when degree 1 is allowed", () => {
    for (let i = 0; i < 100; i++) {
      const notes = makeMelodyPrompt(Math.random, "C", ["3", "5"], 6).notes.map(n => n.note);
      expect(notes[0]).toBe(60);
      for (const n of notes.slice(1)) expect([64, 67]).toContain(n);
    }
  });

  it("repeats the only note there is", () => {
    const m = makeMelodyPrompt(seq(0), "C", ["1"], 3);
    expect(m.notes.map(n => n.note)).toEqual([60, 72, 60, 72]);
  });

  it("never gives the same melody twice running", () => {
    let prev = makeMelodyPrompt(Math.random, "C", ["1", "5"], 2);
    for (let i = 0; i < 100; i++) {
      const m = makeMelodyPrompt(Math.random, "C", ["1", "5"], 2, prev);
      expect(m.notes.map(n => n.note)).not.toEqual(prev.notes.map(n => n.note));
      prev = m;
    }
  });
});

describe("reduceMelody", () => {
  const melody: MelodyPrompt = {
    keyValue: "C:major",
    notes: [
      { degree: "1", note: 60, pc: 0, name: "C" },
      { degree: "5", note: 67, pc: 7, name: "G" },
      { degree: "3", note: 64, pc: 4, name: "E" },
    ],
  };

  it("steps through the notes in order, root first, then counts the melody right first time", () => {
    let s = reduceMelody(initialMelody(melody), { type: "play", note: 60 });
    s = reduceMelody(s, { type: "play", note: 67 });
    expect(s).toMatchObject({ index: 2, status: "waiting" });
    s = reduceMelody(s, { type: "play", note: 64 });
    expect(s).toMatchObject({ index: 3, status: "correct", answered: 1, firstTry: 1 });
    expect(reduceMelody(s, { type: "play", note: 60 })).toBe(s);
  });

  it("needs the exact note: the right one in another octave is wrong", () => {
    const s = reduceMelody(initialMelody(melody), { type: "play", note: 72 });
    expect(s).toMatchObject({ index: 0, status: "wrong", played: 72, missed: true });
  });

  it("holds the step on a wrong note, and the melody then isn't right first time", () => {
    let s = reduceMelody(initialMelody(melody), { type: "play", note: 62 });
    expect(s).toMatchObject({ index: 0, status: "wrong", played: 62, missed: true });
    s = reduceMelody(s, { type: "play", note: 60 });
    s = reduceMelody(s, { type: "play", note: 67 });
    s = reduceMelody(s, { type: "play", note: 64 });
    expect(s).toMatchObject({ status: "correct", answered: 1, firstTry: 0 });
  });

  it("starts the next melody fresh, and counts a skip once", () => {
    let s = reduceMelody(initialMelody(melody), { type: "play", note: 60 });
    s = reduceMelody(s, { type: "skip", prompt: melody });
    expect(s).toMatchObject({ index: 0, status: "waiting", missed: false, answered: 1, firstTry: 0 });
    s = reduceMelody(s, { type: "next", prompt: melody });
    expect(s).toMatchObject({ index: 0, answered: 1 });
  });

  it("is recorded as a whole, grouped by length", () => {
    expect(melodyDrillBody(melody, ["1", "3", "5"], true, true, 4000)).toEqual({
      kind: "drill",
      drill: "melody",
      prompt: "Root + 2 notes",
      detail: { key: "C:major", melody: "1 5 3", length: 2, degrees: "1,3,5" },
      outcome: "corrected",
      ms: 4000,
    });
  });
});

describe("earDrillBody", () => {
  it("records the degree as the prompt, with the key and the degrees on offer", () => {
    const p = makeEarPrompt(seq(0.9, 0), "A", ["1", "5"]);
    expect(earDrillBody(p, ["1", "5"], true, false, 1234.4)).toEqual({
      kind: "drill",
      drill: "ear",
      prompt: "Degree 5",
      detail: { degree: "5", key: "A:major", note: 64, degrees: "1,5" },
      outcome: "firstTry",
      ms: 1234,
    });
  });
});
