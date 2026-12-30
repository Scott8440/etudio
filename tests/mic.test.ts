// Opening the microphone, against a fake AudioContext that can come up dead as iOS leaves it after the browser has
// been in the background: "running", with a clock that doesn't move.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEAD_MS, openMic } from "../src/audio/mic";

/** How each context made in turn behaves: its clock moves, only after suspend and resume, or never */
let behaviours: ("fine" | "reconnects" | "dead")[];
let contexts: FakeContext[];
let signal: number;
let tracks: { stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }[];
let session: { type: string };
let refuse: boolean;

class FakeContext {
  state = "running";
  sampleRate = 48000;
  behaviour = behaviours[contexts.length] ?? "fine";
  frozenAt: number | null = null;
  constructor() {
    contexts.push(this);
  }
  get currentTime() {
    return this.behaviour === "fine" && this.state === "running" ? (this.frozenAt ?? performance.now() / 1000) : 1;
  }
  async suspend() {
    this.state = "suspended";
    if (this.behaviour === "reconnects") this.behaviour = "fine";
  }
  // As iOS may: never settles on a dead context
  resume() {
    this.state = "running";
    return this.behaviour === "dead" ? new Promise<void>(() => {}) : Promise.resolve();
  }
  async close() {
    this.state = "closed";
  }
  createMediaStreamSource = () => ({ connect() {}, disconnect() {} });
  createAnalyser = () => ({ fftSize: 0, getFloatTimeDomainData: (a: Float32Array) => a.fill(signal) });
}

beforeEach(() => {
  vi.useFakeTimers();
  behaviours = [];
  contexts = [];
  signal = 0.1;
  tracks = [];
  session = { type: "playback" };
  refuse = false;
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("navigator", {
    audioSession: session,
    mediaDevices: {
      async getUserMedia() {
        expect(session.type).toBe("play-and-record");
        if (refuse) throw new DOMException("", "NotAllowedError");
        const track = { stop: vi.fn(), onended: null };
        tracks.push(track);
        return { getTracks: () => [track] };
      },
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Opens the microphone, letting any waits run out */
async function open() {
  const opening = openMic(() => {});
  const settled = opening.then(
    mic => ({ mic, error: null }),
    error => ({ mic: null, error }),
  );
  await vi.advanceTimersByTimeAsync(5000);
  return settled;
}
const states = () => contexts.map(c => c.state);

describe("openMic", () => {
  it("makes a new context each time, and closes it with the microphone", async () => {
    for (let i = 1; i <= 2; i++) {
      const { mic } = await open();
      expect(contexts).toHaveLength(i);
      expect(contexts[i - 1].state).toBe("running");
      mic!.close();
      expect(contexts[i - 1].state).toBe("closed");
      expect(tracks[i - 1].stop).toHaveBeenCalledTimes(1);
      expect(session.type).toBe("playback");
    }
  });
  it("reconnects a context whose clock is stopped", async () => {
    behaviours = ["reconnects"];
    const { mic } = await open();
    expect(mic).not.toBeNull();
    expect(states()).toEqual(["running"]);
  });
  it("replaces one that can't be reconnected", async () => {
    behaviours = ["dead", "fine"];
    const { mic } = await open();
    expect(mic).not.toBeNull();
    expect(states()).toEqual(["closed", "running"]);
  });
  it("lets go of everything when audio won't run at all, or the player refuses", async () => {
    behaviours = ["dead", "dead"];
    expect((await open()).error.name).toBe("NoSoundError");
    expect(states()).toEqual(["closed", "closed"]);
    expect(tracks[0].stop).toHaveBeenCalled();
    expect(session.type).toBe("playback");
    refuse = true;
    expect((await open()).error.name).toBe("NotAllowedError");
    expect(states()).toEqual(["closed", "closed", "closed"]);
    expect(session.type).toBe("playback");
  });
  it("knows a dead microphone: only zeros, or a clock that has stopped", async () => {
    const kill = [() => (signal = 0), () => (contexts[1].frozenAt = 1)];
    for (const die of kill) {
      signal = 0.1;
      const { mic } = await open();
      const readFor = (ms: number) => {
        for (let t = 0; t < ms; t += 50) {
          vi.advanceTimersByTime(50);
          mic!.read();
        }
      };
      readFor(DEAD_MS * 2);
      expect(mic!.dead()).toBe(false);
      die();
      readFor(DEAD_MS - 100);
      expect(mic!.dead()).toBe(false);
      readFor(300);
      expect(mic!.dead()).toBe(true);
      mic!.close();
    }
  });
});
