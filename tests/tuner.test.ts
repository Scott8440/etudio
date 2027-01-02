// The tuner: pitch detection on made-up strings (every string of every tuning), the steady reading, the tunings and
// settings, and the page's mode run against a fake microphone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mic } from "../src/audio/mic";
import type { TonePlayer } from "../src/audio/tones";
import { HEAR_MS, READ_MS, startTuner } from "../src/modes/tuner";
import { createAppState, reduceApp } from "../src/state/app";
import { createStore } from "../src/state/store";
import { detectPitch, levelOf, MIN_HZ, windowSize } from "../src/tuner/pitch";
import { createTracker, HOLD_MS } from "../src/tuner/tracker";
import { hzToMidi, lowestHz, sanitizeTunerOptions, stringMidi, TUNINGS } from "../src/tuner/tunings";
import { readingNote, type TunerModel } from "../src/views/tunerView";

const hzOf = (midi: number, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
const seeded =
  (seed = 1) =>
  () =>
    ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** A decaying string: `partials` are the levels of the fundamental and up */
function pluck(hz: number, { rate = 48000, partials = [1, 0.7, 0.5, 0.3, 0.2, 0.1], level = 0.1, noise = 0 } = {}) {
  const random = seeded(7);
  return Float32Array.from({ length: windowSize(rate) }, (_, i) => {
    const t = i / rate;
    let v = 0;
    partials.forEach((p, k) => {
      const f = hz * (k + 1);
      if (f < rate / 2) v += p * Math.exp(-t * (1 + k)) * Math.sin(2 * Math.PI * f * t + k);
    });
    return level * (v + noise * (2 * random() - 1));
  });
}
const centsOff = (samples: Float32Array, hz: number, rate = 48000) => {
  const p = detectPitch(samples, rate);
  return p ? 1200 * Math.log2(p.hz / hz) : NaN;
};

describe("detectPitch", () => {
  const strings = [...new Set(TUNINGS.flatMap(t => t.strings))];
  for (const rate of [44100, 48000, 96000])
    it(`finds every string to within a cent, in and out of tune, at ${rate} Hz`, () => {
      for (const name of strings)
        for (const detune of [-0.45, -0.1, 0, 0.07, 0.4]) {
          const hz = hzOf(stringMidi(name) + detune);
          expect(Math.abs(centsOff(pluck(hz, { rate }), hz, rate)), `${name} ${detune}`).toBeLessThan(1);
        }
    });
  it("keeps the octave when the fundamental is weak, as on a phone's microphone", () => {
    for (const name of strings) {
      const hz = hzOf(stringMidi(name));
      expect(Math.abs(centsOff(pluck(hz, { partials: [0.2, 1, 0.6, 0.4, 0.2] }), hz)), name).toBeLessThan(2);
    }
  });
  it("copes with some noise and a constant offset", () => {
    for (const name of strings) {
      const hz = hzOf(stringMidi(name));
      const samples = pluck(hz, { noise: 0.2 }).map(v => v + 0.2);
      expect(Math.abs(centsOff(samples, hz)), name).toBeLessThan(2);
    }
  });
  it("isn't pulled off a high, quiet note by a rumble in the room", () => {
    const samples = pluck(440, { level: 0.01 }).map((v, i) => v + 0.004 * Math.sin((2 * Math.PI * 35 * i) / 48000));
    expect(Math.abs(centsOff(samples, 440))).toBeLessThan(2);
  });
  it("hears nothing in silence or noise", () => {
    const random = seeded(3);
    expect(detectPitch(new Float32Array(4096), 48000)).toBeNull();
    expect(detectPitch(pluck(110, { level: 0.0005 }), 48000)).toBeNull();
    expect(
      detectPitch(
        Float32Array.from({ length: 4096 }, () => random() - 0.5),
        48000,
      ),
    ).toBeNull();
  });
});

describe("tunings and settings", () => {
  it("names real notes", () => {
    for (const t of TUNINGS) for (const s of t.strings) expect(stringMidi(s), `${t.id} ${s}`).toBeGreaterThan(0);
    expect(TUNINGS[0].strings.map(stringMidi)).toEqual([40, 45, 50, 55, 59, 64]);
  });
  it("falls back to standard guitar at A 440 and keeps A4 in range", () => {
    expect(sanitizeTunerOptions(undefined)).toEqual({ tuning: "guitar", a4: 440 });
    expect(sanitizeTunerOptions({ tuning: "banjo", a4: "x" })).toEqual({ tuning: "guitar", a4: 440 });
    expect(sanitizeTunerOptions({ tuning: "ukulele", a4: 9 })).toEqual({ tuning: "ukulele", a4: 400 });
  });
  it("measures from the A4 chosen", () => {
    expect(hzToMidi(432, 432)).toBe(69);
    expect(hzToMidi(440, 432)).toBeCloseTo(69.3177, 3);
  });
});

describe("tracker", () => {
  const guitar = TUNINGS[0].strings;
  /** Pushes a pitch enough times to fill the median; the last reading */
  const settle = (t: ReturnType<typeof createTracker>, midi: number, from = 0) => {
    let r = null;
    for (let i = 0; i < 5; i++) r = t.push(midi, from + i * 50, 0.1);
    return r;
  };
  it("measures against the closest string of the tuning, never a note between", () => {
    expect(settle(createTracker(guitar), 44.8)).toEqual({
      target: 45,
      string: 1,
      cents: -20,
      inTune: false,
      live: true,
    });
    expect(settle(createTracker(guitar), 64.03)).toMatchObject({ string: 5, cents: 3, inTune: true });
    expect(settle(createTracker(guitar), 57.2)).toMatchObject({ target: 59, string: 4, cents: -180 });
    expect(settle(createTracker(guitar), 41.9)).toMatchObject({ target: 40, string: 0, cents: 190 });
    // Beyond the outer strings, and with strings out of order (the ukulele's high G)
    expect(settle(createTracker(guitar), 65.5)).toMatchObject({ target: 64, string: 5 });
    const ukulele = TUNINGS.find(t => t.id === "ukulele")!.strings;
    expect(settle(createTracker(ukulele), 66.9)).toMatchObject({ target: 67, string: 0, cents: -10 });
    for (const { strings } of TUNINGS.filter(t => t.strings.length))
      for (let midi = 30; midi < 80; midi += 0.7)
        expect(strings.map(stringMidi)).toContain(settle(createTracker(strings), midi)!.target);
  });
  it("measures against the chosen string however far off it is", () => {
    expect(settle(createTracker(guitar, 0), 44.8)).toMatchObject({ target: 40, string: 0, cents: 480 });
  });
  it("measures against any note when chromatic", () => {
    expect(settle(createTracker([]), 61.1)).toMatchObject({ target: 61, string: null, cents: 10 });
  });
  it("doesn't flicker between two notes, or on a stray pitch", () => {
    // Halfway between two strings (G3 and B3), and between two notes when chromatic
    for (const [strings, middle, held] of [
      [guitar, 57, 55],
      [[], 57.5, 57],
    ] as const) {
      const t = createTracker(strings);
      settle(t, middle - 0.05);
      for (let i = 0; i < 10; i++)
        expect(t.push(middle + (i % 2 ? -0.05 : 0.05), 250 + i * 50, 0.1)!.target).toBe(held);
      expect(settle(t, middle + 0.3, 800)!.target).toBeGreaterThan(held);
    }
    const u = createTracker(guitar);
    settle(u, 45);
    expect(u.push(57, 250, 0.1)).toMatchObject({ string: 1, cents: 0 });
  });
  it("holds the last reading, dimmed, then drops it", () => {
    const t = createTracker(guitar);
    settle(t, 45);
    expect(t.push(null, 250, 0)).toMatchObject({ live: true });
    expect(t.push(null, 1000, 0)).toMatchObject({ string: 1, live: false });
    expect(t.push(null, 200 + HOLD_MS + 1, 0)).toBeNull();
  });
});

describe("a pluck heard through a microphone", () => {
  const RATE = 48000;
  interface Ringing {
    midi: number;
    /** Each partial's level, and how fast it dies away */
    partials: number[];
    decay: number[];
    at?: number;
  }
  /** What the tuner shows over `seconds` of these strings, each change once: "G3", or "G3 -20" off by that many cents */
  function shown(tuning: string, strings: Ringing[], seconds = 1.5) {
    const names = TUNINGS.find(t => t.id === tuning)!.strings;
    const tracker = createTracker(names);
    const random = seeded(5);
    const seen: string[] = [];
    for (let from = 0; from < seconds; from += READ_MS / 1000) {
      const samples = Float32Array.from({ length: windowSize(RATE) }, (_, i) => {
        let v = 0.001 * (random() - 0.5);
        for (const { midi, partials, decay, at = 0 } of strings) {
          const t = from + i / RATE - at;
          if (t >= 0)
            partials.forEach((p, k) => {
              v += 0.1 * p * Math.exp(-t * decay[k]) * Math.sin(2 * Math.PI * hzOf(midi) * (k + 1) * t + k);
            });
        }
        return v;
      });
      const pitch = detectPitch(samples, RATE, Math.max(MIN_HZ, lowestHz(names, 440)));
      const r = tracker.push(pitch && hzToMidi(pitch.hz, 440), from * 1000, levelOf(samples), pitch?.octaveGain);
      const text = r ? names[r.string!] + (Math.abs(r.cents) >= 5 ? ` ${Math.round(r.cents / 10) * 10}` : "") : "";
      if (text && seen[seen.length - 1] !== text) seen.push(text);
    }
    return seen;
  }

  it("keeps to the G string however weak its fundamental, not E4 3 semitones sharp", () => {
    for (const weak of [0.3, 0.1, 0.07, 0.05, 0.02, 0])
      for (const [midi, text] of [
        [55, "G3"],
        [54.5, "G3 -50"],
      ] as const)
        expect(
          shown("guitar", [{ midi, partials: [weak, 1, weak * 0.7, 0.4], decay: [1, 1.2, 2, 2.5] }]),
          `${weak} ${midi}`,
        ).toEqual([text]);
  });
  it("keeps to the string as its fundamental dies away before the octave", () => {
    expect(shown("guitar", [{ midi: 55, partials: [0.5, 1, 0.4, 0.3], decay: [3, 0.8, 3, 2] }], 3)).toEqual(["G3"]);
  });
  it("still takes a flat E4 string for itself", () => {
    for (const midi of [61.6, 62, 63])
      expect(shown("guitar", [{ midi, partials: [1, 0.5, 0.3], decay: [1, 2, 3] }])).toEqual([
        `E4 ${Math.round((midi - 64) * 10) * 10}`,
      ]);
  });
  it("keeps to the string while others ring along", () => {
    const along = (midi: number): Ringing => ({ midi, partials: [0.05, 0.03, 0.03], decay: [1, 1, 1] });
    const g = (midi: number): Ringing => ({ midi, partials: [1, 0.5, 0.2], decay: [2, 3, 4] });
    expect(shown("guitar", [g(55), along(50), along(59), along(64)])).toEqual(["G3"]);
    expect(shown("ukulele", [g(67), along(60), along(64), along(69)])).toEqual(["G4"]);
  });
  it("moves on with the next pluck, even to the same note an octave up", () => {
    const string = (midi: number, at = 0): Ringing => ({ midi, at, partials: [1, 0.5, 0.3], decay: [1.5, 2, 2] });
    expect(shown("guitar", [string(55), string(64, 2)], 3)).toEqual(["G3", "E4"]);
    expect(shown("dadgad", [string(50), string(62, 2)], 3)).toEqual(["D3", "D4"]);
  });
  it("moves on to a string plucked too softly to show as a rise, once it's been heard for a while", () => {
    const t = createTracker(TUNINGS[0].strings);
    for (let i = 0; i < 5; i++) t.push(55, i * 50, 0.1);
    const after = Array.from({ length: 20 }, (_, i) => t.push(64, 250 + i * 50, 0.1)!.string);
    expect(after.slice(0, 11)).toEqual(Array(11).fill(3));
    expect(after[19]).toBe(5);
  });
});

describe("readingNote", () => {
  const at = (target: number, string: number | null) => ({ target, string, cents: 0, inTune: true, live: true });
  it("spells a string as its tuning does, and chromatic notes with sharps", () => {
    const halfDown = TUNINGS.find(t => t.id === "halfDown")!.strings;
    expect(readingNote(at(39, 0), halfDown)).toEqual(["Eb", "2"]);
    expect(readingNote(at(46, null), [])).toEqual(["A#", "2"]);
  });
});

describe("the tuner page", () => {
  let win: EventTarget, doc: EventTarget & { hidden: boolean };
  beforeEach(() => {
    vi.useFakeTimers();
    win = new EventTarget();
    doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", doc);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function start({ refuse = false } = {}) {
    const store = createStore(reduceApp, createAppState());
    const shown: TunerModel[] = [];
    const played: number[] = [];
    let actions: Parameters<Parameters<typeof startTuner>[0]["views"]["tuner"]["show"]>[0];
    let sound: Float32Array = new Float32Array(4096);
    let ended = () => {};
    let dead = false;
    const mic = { sampleRate: 48000, read: () => sound, dead: () => dead, close: vi.fn() } satisfies Mic;
    const letSleep = vi.fn();
    const mode = startTuner({
      store,
      keepAwake: () => letSleep,
      views: {
        tuner: { show: a => (actions = a), render: m => shown.push(m), clear() {} },
        tones: { play: (m: number) => played.push(m), stopNotes() {}, latency: () => 0 } as unknown as TonePlayer,
      },
      openMic: async onEnded => {
        ended = onEnded;
        if (refuse) throw Object.assign(new Error(), { name: "NotAllowedError" });
        return mic;
      },
    });
    return {
      store,
      mode,
      mic,
      letSleep,
      played,
      actions: actions!,
      now: () => shown[shown.length - 1],
      hear: (midi: number | null) => (sound = midi == null ? new Float32Array(4096) : pluck(hzOf(midi))),
      unplug: () => ended(),
      die: () => (dead = true),
      wait: (ms: number) => vi.advanceTimersByTimeAsync(ms),
    };
  }

  it("asks for the microphone only on Start, and reads the string", async () => {
    const t = start();
    expect(t.now()).toMatchObject({ state: "off", reading: null });
    t.actions.toggle();
    expect(t.now().state).toBe("asking");
    t.hear(44.9);
    await t.wait(READ_MS * 6);
    expect(t.now()).toMatchObject({ state: "on", reading: { string: 1, cents: -10 } });
    t.actions.toggle();
    expect(t.mic.close).toHaveBeenCalledTimes(1);
    expect(t.now()).toMatchObject({ state: "off", reading: null });
  });
  it("lets go of the microphone when the page closes, even while still asking", async () => {
    const t = start();
    t.actions.toggle();
    t.mode.stop();
    await t.wait(0);
    expect(t.mic.close).toHaveBeenCalledTimes(1);
    const u = start();
    u.actions.toggle();
    await u.wait(READ_MS);
    u.mode.stop();
    expect(u.mic.close).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("lets go of the microphone in the background, and waits for Start on coming back", async () => {
    const hide = () => {
      doc.hidden = true;
      doc.dispatchEvent(new Event("visibilitychange"));
    };
    for (const leave of [hide, () => win.dispatchEvent(new Event("pagehide"))]) {
      doc.hidden = false;
      const t = start();
      t.actions.toggle();
      await t.wait(READ_MS);
      leave();
      expect(t.mic.close).toHaveBeenCalledTimes(1);
      expect(t.now()).toMatchObject({ state: "off", problem: expect.stringContaining("background") });
      doc.hidden = false;
      doc.dispatchEvent(new Event("visibilitychange"));
      expect(t.now().state).toBe("off");
      t.actions.toggle();
      await t.wait(READ_MS);
      expect(t.now()).toMatchObject({ state: "on", problem: "" });
      t.mode.stop();
    }
    // Still asking when it goes: the microphone is let go of as soon as it's granted
    const u = start();
    u.actions.toggle();
    hide();
    await u.wait(0);
    expect(u.mic.close).toHaveBeenCalledTimes(1);
    u.mode.stop();
  });
  it("keeps the screen on for as long as the page is open", async () => {
    const t = start();
    t.actions.toggle();
    await t.wait(0);
    t.actions.toggle();
    expect(t.letSleep).not.toHaveBeenCalled();
    t.mode.stop();
    expect(t.letSleep).toHaveBeenCalledTimes(1);
  });
  it("says why when the microphone is refused or goes away", async () => {
    const t = start({ refuse: true });
    t.actions.toggle();
    await t.wait(0);
    expect(t.now()).toMatchObject({ state: "off", problem: expect.stringContaining("blocked") });
    const u = start();
    u.actions.toggle();
    await u.wait(0);
    u.unplug();
    expect(u.now()).toMatchObject({ state: "off", problem: expect.stringContaining("disconnected") });
    expect(u.mic.close).toHaveBeenCalled();
  });
  it("says so when no sound comes from the microphone, rather than waiting for ever", async () => {
    const t = start();
    t.actions.toggle();
    await t.wait(READ_MS);
    t.die();
    await t.wait(READ_MS);
    expect(t.now()).toMatchObject({ state: "off", problem: expect.stringContaining("no sound") });
    expect(t.mic.close).toHaveBeenCalledTimes(1);
  });
  it("locks to a string, and unlocks on a second tap or a new tuning", async () => {
    const t = start();
    t.actions.pickString(0);
    expect(t.now().locked).toBe(0);
    t.actions.toggle();
    t.hear(45);
    await t.wait(READ_MS * 6);
    expect(t.now().reading).toMatchObject({ string: 0, cents: 500 });
    t.actions.pickString(0);
    expect(t.now().locked).toBeNull();
    t.actions.pickString(3);
    t.actions.setOptions({ tuning: "ukulele" });
    expect(t.now()).toMatchObject({ locked: null, options: { tuning: "ukulele" } });
  });
  it("plays the chosen string's note at the A4 in use, and doesn't listen to itself", async () => {
    const t = start();
    t.actions.toggle();
    await t.wait(0);
    t.actions.setOptions({ a4: 432 });
    t.actions.hear();
    expect(t.played).toEqual([]);
    t.actions.pickString(1);
    t.hear(45);
    t.actions.hear();
    expect(t.played[0]).toBeCloseTo(45 + 12 * Math.log2(432 / 440), 6);
    await t.wait(HEAR_MS - READ_MS);
    expect(t.now()).toMatchObject({ playing: true, reading: null });
    await t.wait(READ_MS * 8);
    expect(t.now().reading).not.toBeNull();
  });
});
