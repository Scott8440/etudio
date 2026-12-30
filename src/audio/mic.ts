// The microphone, for the tuner: asked for only when the player starts it, and let go of when they stop.
import { windowSize } from "../tuner/pitch";

export interface Mic {
  readonly sampleRate: number;
  /** The latest samples (the same array each time) */
  read(): Float32Array;
  /** Nothing has come from it for DEAD_MS: a stopped clock or exact zeros, which no working microphone gives */
  dead(): boolean;
  /** Lets go of the microphone */
  close(): void;
}

/** Safari's audio session: "playback" (the app's usual) can't record */
const setSession = (type: "playback" | "play-and-record") => {
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session)
    try {
      session.type = type;
    } catch {}
};

/** How long the audio clock gets to start moving before the next remedy is tried */
export const CLOCK_WAIT_MS = 1000;
const CLOCK_POLL_MS = 50;
/** Nothing from the microphone for this long, and it counts as dead */
export const DEAD_MS = 3000;

/** Whether the context's clock moves (its state can't be trusted: see `runningContext`) */
async function clockMoves(ctx: AudioContext): Promise<boolean> {
  const from = ctx.currentTime;
  for (let waited = 0; waited < CLOCK_WAIT_MS; waited += CLOCK_POLL_MS) {
    await new Promise(r => setTimeout(r, CLOCK_POLL_MS));
    if (ctx.currentTime !== from) return true;
  }
  return false;
}

/**
 * Makes sure audio really runs, and returns the context it runs in. After the browser has been in the background, iOS
 * can leave a context saying "running" with its clock stopped, and everything read from it silent. Suspending and
 * resuming it opens the audio device again; failing that, a new context.
 */
async function runningContext(ctx: AudioContext): Promise<AudioContext> {
  // Not awaited: iOS can leave these promises pending for good
  if (ctx.state !== "running") ctx.resume().catch(() => {});
  if (await clockMoves(ctx)) return ctx;
  ctx
    .suspend()
    .then(() => ctx.resume())
    .catch(() => {});
  if (await clockMoves(ctx)) return ctx;
  shut(ctx);
  const fresh = new AudioContext();
  fresh.resume().catch(() => {});
  if (await clockMoves(fresh)) return fresh;
  shut(fresh);
  throw new DOMException("The audio clock doesn't move", "NoSoundError");
}
const shut = (ctx: AudioContext) => {
  if (ctx.state !== "closed") ctx.close().catch(() => {});
};

/**
 * Asks for the microphone and listens. Rejects if there's none or the player refuses. `onEnded`: it went away by
 * itself (unplugged, or permission withdrawn).
 *
 * It has an AudioContext of its own, new each time and closed with it, not the app's shared one, which may have been
 * left dead by a trip to the background.
 */
export async function openMic(onEnded: () => void): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("No microphone access", "NotSupportedError");
  setSession("play-and-record");
  // Made before the first await, while still inside the player's click
  let ctx = new AudioContext();
  let stream: MediaStream | null = null;
  const release = () => {
    for (const track of stream?.getTracks() ?? []) {
      track.onended = null;
      track.stop();
    }
    shut(ctx);
    setSession("playback");
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // Processing meant for speech bends and gates a ringing string
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    ctx = await runningContext(ctx);
  } catch (e) {
    release();
    throw e;
  }
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = windowSize(ctx.sampleRate);
  source.connect(analyser); // and no further, so the microphone isn't heard
  const samples = new Float32Array(analyser.fftSize);
  for (const track of stream.getTracks()) track.onended = onEnded;
  let clock = -1,
    aliveAt = performance.now();
  return {
    sampleRate: ctx.sampleRate,
    read() {
      analyser.getFloatTimeDomainData(samples);
      if (ctx.currentTime !== clock && samples.some(v => v !== 0)) aliveAt = performance.now();
      clock = ctx.currentTime;
      return samples;
    },
    dead: () => performance.now() - aliveAt > DEAD_MS,
    close() {
      source.disconnect();
      release();
    },
  };
}

/** What to tell the player when the microphone couldn't be opened */
export function micProblem(e: unknown): string {
  switch ((e as { name?: string } | null)?.name) {
    case "NotAllowedError":
      return "The microphone is blocked. Allow it for this page in the browser's site settings, then press Start.";
    case "NotFoundError":
      return "No microphone was found. Connect one, then press Start.";
    case "NotReadableError":
      return "The microphone couldn't be opened. Another app may be using it.";
    case "NoSoundError":
      return "The microphone is on, but no sound is coming from it. Press Start to try again, or reload the page.";
    case "NotSupportedError":
      return "This browser gives no microphone access here. The tuner needs a page served over https.";
    default:
      return "The microphone couldn't be started.";
  }
}
