// Pitch detection for the tuner: the pitch of one plucked string from a short stretch of microphone samples. The
// McLeod pitch method: compare the sound with itself shifted by each possible period (a normalised autocorrelation)
// and take the shortest period that matches about as well as the best one. It follows the repeating shape rather than
// the loudest partial, so it still finds a low string whose fundamental a phone's microphone barely picks up.

export interface Pitch {
  hz: number;
  /** How well the sound repeats at that period: 1 is a perfect repeat, noise is near 0 */
  clarity: number;
}

/** The range listened for: from below a guitar's low D (73 Hz) to well above a ukulele's A (440 Hz) */
export const MIN_HZ = 62,
  MAX_HZ = 1200;
/** Quieter than this (RMS, full scale 1) counts as silence */
export const SILENCE_RMS = 0.002;
/** Repeats less well than this: noise, or several strings at once */
export const MIN_CLARITY = 0.85;
/** The first peak at least this fraction of the highest is the period. Lower, a strong octave partial is taken for
 *  the note; higher, noise can push the choice on to two periods, an octave down. */
const PEAK_SHARE = 0.95;

/** Samples to read at a time: a power of two (the analyser needs one) holding several periods of the lowest note */
export const windowSize = (sampleRate: number) => 2 ** Math.ceil(Math.log2(sampleRate * 0.075));

/** The pitch of `samples`, or null for silence, noise or a pitch out of range */
export function detectPitch(samples: Float32Array, sampleRate: number): Pitch | null {
  const n = samples.length;
  let mean = 0;
  for (const v of samples) mean += v;
  mean /= n;
  const x = new Float32Array(n);
  let energy = 0;
  for (let i = 0; i < n; i++) {
    x[i] = samples[i] - mean;
    energy += x[i] * x[i];
  }
  if (Math.sqrt(energy / n) < SILENCE_RMS) return null;

  // match[lag]: 1 where the sound repeats exactly after `lag` samples, -1 where it's upside down
  const longest = Math.min(Math.ceil(sampleRate / MIN_HZ) + 1, n >> 1);
  const match = new Float32Array(longest + 1);
  let power = 2 * energy;
  for (let lag = 0; lag <= longest; lag++) {
    let sum = 0;
    for (let i = 0; i < n - lag; i++) sum += x[i] * x[i + lag];
    match[lag] = power > 0 ? (2 * sum) / power : 0;
    // The overlap at the next lag loses a sample at each end
    power -= x[lag] * x[lag] + x[n - 1 - lag] * x[n - 1 - lag];
  }

  // The highest point of each hump above zero, after the one at lag 0
  const peaks: { lag: number; height: number }[] = [];
  let lag = 1;
  while (lag < longest && match[lag] > 0) lag++;
  while (lag < longest) {
    while (lag < longest && match[lag] <= 0) lag++;
    let top = 0;
    for (; lag < longest && match[lag] > 0; lag++)
      if (match[lag] > match[lag - 1] && match[lag] >= match[lag + 1] && (!top || match[lag] > match[top])) top = lag;
    if (top) peaks.push(vertex(match, top));
  }
  const highest = Math.max(0, ...peaks.map(p => p.height));
  if (highest < MIN_CLARITY) return null;
  const first = peaks.find(p => p.height >= PEAK_SHARE * highest)!;
  // Measured over as many periods as fit, dividing the error by their number: a high note's one period is only about
  // a hundred samples, where a rumble in the room can shift the peak by several cents
  let period = first.lag;
  for (const p of peaks) {
    const periods = Math.round(p.lag / period);
    if (p.height >= PEAK_SHARE * first.height && Math.abs(p.lag / periods - period) < 0.02 * period)
      period = p.lag / periods;
  }
  const hz = sampleRate / period;
  return hz >= MIN_HZ && hz <= MAX_HZ ? { hz, clarity: Math.min(1, first.height) } : null;
}

/**
 * The top of the parabola that best fits a peak: the period to a fraction of a sample. Fitted over a hundredth of the
 * period either side, since a low note's peak is broad and noise would move a parabola through only three points.
 */
function vertex(y: Float32Array, i: number): { lag: number; height: number } {
  const reach = Math.min(Math.max(1, Math.round(i / 100)), y.length - 1 - i);
  const n = 2 * reach + 1;
  let sum = 0,
    first = 0,
    second = 0,
    squares = 0,
    fourths = 0;
  for (let d = -reach; d <= reach; d++) {
    const v = y[i + d];
    sum += v;
    first += d * v;
    second += d * d * v;
    squares += d * d;
    fourths += d ** 4;
  }
  const curve = (n * second - squares * sum) / (n * fourths - squares * squares),
    slope = first / squares,
    middle = (sum - curve * squares) / n;
  const shift = curve < 0 ? Math.max(-reach, Math.min(reach, -slope / (2 * curve))) : 0;
  return { lag: i + shift, height: middle + slope * shift + curve * shift * shift };
}
