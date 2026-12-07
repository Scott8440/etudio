// Jazz voicings in chord practice: the forms each voicing makes, judging their exact shape, and the prompt display.
import { describe, expect, it } from "vitest";
import {
  type ChordPracticeAction,
  type ChordPracticeState,
  initialChordPractice,
  reduceChordPractice,
} from "../src/exercises/chordPractice";
import type { ChordPrompt } from "../src/exercises/chordPrompt";
import {
  formShape,
  isVoiced,
  requireVoicing,
  sanitizeVoicing,
  spellForm,
  voicingLabel,
  voicingTypes,
  VOICINGS,
  withVoicing,
} from "../src/exercises/voicings";
import { chordDrillBody } from "../src/progress/records";
import { chordPracticeDisplay } from "../src/views/practice";

const chord = (root: string, rootPc: number, type: string, id: string, form?: number): ChordPrompt => ({
  rootPc,
  root,
  type,
  voicing: form == null ? { id } : { id, form },
});
const names = (p: ChordPrompt) =>
  requireVoicing(p.voicing!.id)
    .forms(p.type)
    .map(f => spellForm(p, f).join(" "));
const run = (s: ChordPracticeState, ...actions: ChordPracticeAction[]) =>
  actions.reduce((x, a) => reduceChordPractice(x, a), s);
const held = (...notes: number[]): ChordPracticeAction => ({ type: "held", notes });

describe("forms", () => {
  it("drop 2, drop 3 and drop 2 and 4 of Cmaj7, root on top first", () => {
    expect(names(chord("C", 0, "maj7", "drop2"))).toEqual(["B E G C", "C G B E", "E B C G", "G C E B"]);
    expect(names(chord("C", 0, "maj7", "drop3"))).toEqual(["G E B C", "B G C E", "C B E G", "E C G B"]);
    expect(names(chord("C", 0, "maj7", "drop24"))).toEqual(["E B G C", "G C B E", "B E C G", "C G E B"]);
    expect(
      requireVoicing("drop2")
        .forms("maj7")
        .map(f => f.label),
    ).toEqual(["root on top", "3rd on top", "5th on top", "7th on top"]);
  });

  it("root position and shells", () => {
    expect(names(chord("C", 0, "maj7", "rootPosition"))).toEqual(["C E G B"]);
    expect(names(chord("D", 2, "sus4", "rootPosition"))).toEqual(["D G A"]);
    expect(names(chord("C", 0, "7", "shell"))).toEqual(["C E Bb", "C Bb E"]);
    expect(names(chord("A", 9, "m6", "shell"))).toEqual(["A C F#", "A F# C"]);
    expect(
      requireVoicing("shell")
        .forms("m6")
        .map(f => f.label),
    ).toEqual(["6th on top", "3rd on top"]);
    const shell = chord("C", 0, "7", "shell");
    expect(isVoiced([36, 46, 52], shell)).toBe(true); // C2 B♭2 E3
    expect(isVoiced([36, 40, 46], shell)).toBe(true); // C2 E2 B♭2
    expect(isVoiced([36, 40, 43, 46], shell)).toBe(false); // with the 5th
    expect(isVoiced([60, 64, 67, 71], chord("C", 0, "maj7", "rootPosition"))).toBe(true);
    expect(isVoiced([48, 64, 67, 71], chord("C", 0, "maj7", "rootPosition"))).toBe(false); // spread
  });

  it("rootless A and B, So What and Kenny Barron", () => {
    expect(names(chord("C", 0, "7", "rootless"))).toEqual(["E A Bb D", "Bb D E A"]);
    expect(names(chord("D", 2, "m9", "rootless"))).toEqual(["F A C E", "C E F A"]);
    expect(names(chord("D", 2, "m7", "soWhat"))).toEqual(["D G C F A"]);
    expect(names(chord("D", 2, "m7", "barron"))).toEqual(["D A E F C G"]);
  });

  it("every form of every type a voicing lists is spelled and has one tone per note, adjacent within an octave", () => {
    for (const v of VOICINGS)
      for (const type of v.types)
        for (const f of v.forms(type)) {
          const shape = formShape(f);
          expect(
            shape.slice(1).every((x, i) => x - shape[i] > 0 && x - shape[i] < 12),
            `${v.id} ${type}`,
          ).toBe(true);
          expect(f.lh).toBeGreaterThan(0);
        }
  });

  it("spells from the prompt's root", () => {
    expect(names(chord("Db", 1, "maj7", "drop2"))[3]).toBe("Ab Db F C");
  });
});

describe("judging the shape", () => {
  const drop2 = chord("C", 0, "maj7", "drop2");
  it("takes the exact spacing in any octave, any form unless one is asked for", () => {
    expect(isVoiced([55, 60, 64, 71], drop2)).toBe(true); // G3 C4 E4 B4
    expect(isVoiced([67, 72, 76, 83], drop2)).toBe(true); // an octave up
    expect(isVoiced([52, 59, 60, 67], drop2)).toBe(true); // E B C G, 5th on top
    expect(isVoiced([60, 64, 67, 71], drop2)).toBe(false); // close position
    expect(isVoiced([55, 60, 64, 59 + 24], drop2)).toBe(false); // B an octave too high
    expect(isVoiced([52, 59, 60, 67], { ...drop2, voicing: { id: "drop2", form: 3 } })).toBe(false);
    expect(isVoiced([55, 60, 64, 71], { ...drop2, voicing: { id: "drop2", form: 3 } })).toBe(true);
  });

  it("allows the root below where the voicing does, at any distance", () => {
    expect(isVoiced([36, 55, 60, 64, 71], drop2)).toBe(true);
    expect(isVoiced([38, 55, 60, 64, 71], drop2)).toBe(false); // D isn't the root
    const rootless = chord("C", 0, "7", "rootless");
    expect(isVoiced([64, 69, 70, 74], rootless)).toBe(true);
    expect(isVoiced([36, 64, 69, 70, 74], rootless)).toBe(true);
    expect(isVoiced([36, 50, 55, 60, 65, 69], chord("D", 2, "m7", "soWhat"))).toBe(false);
  });

  it("chord practice marks a close voicing wrong and the drop 2 right", () => {
    let s = initialChordPractice(drop2);
    s = run(s, held(60, 64, 67, 71), held());
    expect(s.status).toBe("wrong");
    expect(chordPracticeDisplay(s, null).feedback).toBe(
      "✗ Drop 2, 7th on top, from the bottom: left hand G, right hand C E B, with the root C below if you like",
    );
    s = run(s, held(55, 60, 64, 71));
    expect(s.status).toBe("correct");
  });

  it("the miss names the form nearest what was played: same top note, else same bottom", () => {
    const s = run(initialChordPractice(drop2), held(60, 64, 67, 72), held()); // C E G C: C on top
    expect(chordPracticeDisplay(s, null).feedback).toContain("Drop 2, root on top");
    const r = run(initialChordPractice(chord("C", 0, "7", "rootless")), held(64, 67, 70, 72), held());
    expect(chordPracticeDisplay(r, null).feedback).toBe(
      "✗ Rootless A, from the bottom: E A B♭ D, with the root C below if you like",
    );
  });
});

describe("prompts", () => {
  it("keeps only the selected types the voicing has, or all of its own", () => {
    expect(voicingTypes(requireVoicing("soWhat"), ["M", "m7", "7"])).toEqual({ types: ["m7"], filterIgnored: false });
    expect(voicingTypes(requireVoicing("soWhat"), ["M", "m"])).toEqual({ types: ["m7"], filterIgnored: true });
  });

  it("asks for a form when specific, replacing an inversion", () => {
    const p = withVoicing(
      () => 0.6,
      { rootPc: 0, root: "C", type: "maj7", inversion: { number: 1, bass: "E", bassPc: 4 } },
      "drop2",
      true,
    );
    expect(p.inversion).toBeUndefined();
    expect(p.voicing).toEqual({ id: "drop2", form: 2 });
    expect(voicingLabel(p)).toBe("Drop 2, 5th on top");
    expect(withVoicing(() => 0.6, { rootPc: 2, root: "D", type: "m7" }, "soWhat", true).voicing).toEqual({
      id: "soWhat",
    });
    expect(voicingLabel(chord("C", 0, "7", "rootless", 1))).toBe("Rootless B");
  });

  it("the display names the voicing and records keep it", () => {
    const d = chordPracticeDisplay(initialChordPractice(chord("C", 0, "maj7", "drop2")), null);
    expect(d.label).toBe("Play this chord as a Drop 2 voicing");
    expect(d.sub).toBe("C major seventh · Drop 2, any form");
    const body = chordDrillBody(chord("C", 0, "maj7", "drop2", 1), true, false, 1000);
    expect(body.prompt).toBe("Cmaj7 (Drop 2, 3rd on top)");
    expect(body.detail).toMatchObject({ voicing: "drop2", form: 1 });
  });

  it("sanitizes the setting", () => {
    expect(sanitizeVoicing("drop3")).toBe("drop3");
    expect(sanitizeVoicing("drop9")).toBe("any");
  });
});
