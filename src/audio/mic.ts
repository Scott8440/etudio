// The microphone, for the tuner: asked for only when the player starts it, and let go of when they stop.
import { audioContext, unlockAudio } from "./context";
import { windowSize } from "../tuner/pitch";

export interface Mic {
  readonly sampleRate: number;
  /** The latest samples (the same array each time) */
  read(): Float32Array;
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

/**
 * Asks for the microphone and listens. Rejects if there's none or the player refuses. `onEnded`: it went away by
 * itself (unplugged, or permission withdrawn).
 */
export async function openMic(onEnded: () => void): Promise<Mic> {
  // Made and resumed before the first await, while still inside the player's click
  const ctx = audioContext();
  unlockAudio();
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("No microphone access", "NotSupportedError");
  setSession("play-and-record");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // Processing meant for speech bends and gates a ringing string
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    setSession("playback");
    throw e;
  }
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = windowSize(ctx.sampleRate);
  source.connect(analyser); // and no further, so the microphone isn't heard
  const samples = new Float32Array(analyser.fftSize);
  for (const track of stream.getTracks()) track.onended = onEnded;
  return {
    sampleRate: ctx.sampleRate,
    read() {
      analyser.getFloatTimeDomainData(samples);
      return samples;
    },
    close() {
      for (const track of stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      source.disconnect();
      setSession("playback");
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
    case "NotSupportedError":
      return "This browser gives no microphone access here. The tuner needs a page served over https.";
    default:
      return "The microphone couldn't be started.";
  }
}
