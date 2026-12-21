/**
 * Web Audio API Pitch Detection Utilities
 *
 * Pure signal-processing functions for real-time pitch detection from a microphone
 * `AnalyserNode`.
 *
 * ## Algorithm Overview
 * 1. **RMS (Root Mean Square)**: Measures signal volume. Used as a gate to avoid
 *    detecting pitch in silence.
 * 2. **NSDF (normalised autocorrelation, McLeod)**: Computes the lag at which the waveform best repeats
 *    itself. The period `T0` corresponds to the fundamental frequency `f = sampleRate / T0`.
 * 3. **Parabolic Interpolation**: Refines the integer-lag autocorrelation peak
 *    to sub-sample accuracy, reducing frequency estimation error.
 * 4. **MIDI Conversion**: Maps Hz to a MIDI note number.
 */

/** Result of a single pitch detection frame. */
export interface PitchResult {
  /** Detected fundamental frequency in Hz. */
  frequency: number;
  /** Equivalent MIDI note number (float; 69 = A4 = 440 Hz). */
  note: number;
  /** Approximate signal amplitude (0.0 to 1.0 RMS). */
  volume: number;
}

/**
 * Computes the Root Mean Square (RMS) amplitude of a PCM audio buffer.
 *
 * Used as a volume gate: if RMS is below `MIN_PITCH_RMS`,
 * the signal is too quiet to detect pitch reliably.
 *
 * @param buffer - Float32Array of PCM samples in the range [-1.0, 1.0].
 * @returns RMS value in the range [0.0, ~1.0].
 */
export const computeRMS = (buffer: Float32Array): number => {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    sum += buffer[i] * buffer[i];
  }
  return Math.sqrt(sum / buffer.length);
};

/**
 * Silence gate (RMS). Phone microphones run without automatic gain control here, so singing
 * at arm's length often stays well below 0.01; a frame this quiet is still analysed, and the
 * clarity check below rejects noise instead.
 */
export const MIN_PITCH_RMS = 0.003;
/**
 * Lowest / highest detected fundamental: voices, and instruments in Melodiq Notes (bass E1 to piano C8).
 * With the 2048-sample analyser frame a period fits twice only down to ~43 Hz (44.1 kHz) / ~47 Hz
 * (48 kHz); below that the NSDF still works on the shorter overlap, but less reliably.
 */
const MIN_FREQUENCY_HZ = 40;
const MAX_FREQUENCY_HZ = 4200;
/** NSDF height at the period needed to count as a pitched (voiced) frame. */
const MIN_CLARITY = 0.5;
/**
 * The period is the smallest-lag key maximum whose NSDF height reaches this share of the highest
 * key maximum (McLeod's "k"): prefers the fundamental over its multiples, while a strong 2nd
 * harmonic's peak at T/2 (clearly lower in the normalised function) does not win.
 */
const PEAK_TOLERANCE = 0.9;

/** Sub-sample peak of `f` around index `i` by parabolic interpolation: `[lag, height]`. */
const interpolatePeak = (f: Float64Array, i: number): [number, number] => {
  const a = (f[i - 1] + f[i + 1] - 2 * f[i]) / 2;
  const b = (f[i + 1] - f[i - 1]) / 2;
  if (a >= 0) return [i, f[i]];
  return [i - b / (2 * a), f[i] - (b * b) / (4 * a)];
};

/**
 * Normalised square difference function (McLeod & Wyvill): `2 r(τ) / m(τ)` with `r` the
 * autocorrelation and `m` the energy of both overlapping parts. Lies in [-1, 1] at every lag, so
 * peaks at different lags compare fairly (no bias towards short lags or loud frame parts).
 */
const computeNsdf = (x: Float32Array, maxLag: number): Float64Array => {
  const n = x.length;
  const nsdf = new Float64Array(maxLag + 1);
  let m = 0;
  for (let j = 0; j < n; j++) m += 2 * x[j] * x[j];
  for (let lag = 0; lag <= maxLag; lag++) {
    let r = 0;
    for (let j = 0; j < n - lag; j++) r += x[j] * x[j + lag];
    nsdf[lag] = m > 0 ? (2 * r) / m : 0;
    m -= x[n - 1 - lag] * x[n - 1 - lag] + x[lag] * x[lag];
  }
  return nsdf;
};

/**
 * Key maxima of the NSDF: the highest index of every positive region between zero crossings,
 * skipping the region around lag 0. A region still open at `maxLag` counts only if its maximum
 * is a real peak (falls off again before `maxLag`).
 */
const keyMaxima = (nsdf: Float64Array): number[] => {
  const last = nsdf.length - 1;
  const peaks: number[] = [];
  let i = 1;
  while (i < last && nsdf[i] > 0) i++; // skip the lag-0 lobe
  let best = -1;
  for (; i < last; i++) {
    if (nsdf[i] > 0) {
      if (best < 0 || nsdf[i] > nsdf[best]) best = i;
    } else if (best >= 0) {
      peaks.push(best);
      best = -1;
    }
  }
  if (best >= 0 && best < last && nsdf[best] > nsdf[best + 1]) peaks.push(best);
  return peaks;
};

/**
 * Detects the fundamental frequency of a PCM audio buffer with the McLeod pitch method (NSDF).
 *
 * **Algorithm**:
 * 1. Removes the frame's mean (DC offset), then rejects frames with RMS below `MIN_PITCH_RMS`
 *    (silence gate; a constant offset alone counts as silence).
 * 2. Trims leading/trailing samples above 20 % of the frame's own peak.
 * 3. Computes the NSDF for lags up to the period of `MIN_FREQUENCY_HZ`.
 * 4. Collects all key maxima, interpolates each, and takes the smallest lag whose height is
 *    within `PEAK_TOLERANCE` of the highest one (no octave-up / octave-down errors).
 * 5. Rejects the frame when that height is below `MIN_CLARITY` (noise, breath, consonants).
 *
 * @param input - Float32Array of PCM samples (typically 2048 samples from AnalyserNode); not modified.
 * @param sampleRate - The AudioContext sample rate in Hz (e.g., 44100, 48000).
 * @returns Detected frequency in Hz, or `-1` if the signal is too quiet or unpitched.
 */
export const autoCorrelate = (input: Float32Array, sampleRate: number): number => {
  const SIZE = input.length;
  if (SIZE === 0) return -1;
  // Remove the frame's mean (DC offset of cheap microphones) on a copy: the caller's buffer stays intact
  let mean = 0;
  for (let i = 0; i < SIZE; i++) mean += input[i];
  mean /= SIZE;
  const buffer = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) buffer[i] = input[i] - mean;
  let sumOfSquares = 0;
  let peak = 0;
  for (let i = 0; i < SIZE; i++) {
    const val = buffer[i];
    sumOfSquares += val * val;
    const abs = Math.abs(val);
    if (abs > peak) peak = abs;
  }
  if (Math.sqrt(sumOfSquares / SIZE) < MIN_PITCH_RMS) return -1; // Not enough signal

  let r1 = 0;
  let r2 = SIZE - 1;
  const threshold = 0.2 * peak;
  // Trim buffer to meaningful signal start/end
  for (let i = 0; i < SIZE / 2; i++) {
    if (Math.abs(buffer[i]) < threshold) {
      r1 = i;
      break;
    }
  }
  for (let i = 1; i < SIZE / 2; i++) {
    if (Math.abs(buffer[SIZE - i]) < threshold) {
      r2 = SIZE - i;
      break;
    }
  }

  const trimmed = buffer.subarray(r1, r2);
  // Longer lags than the lowest note's period are never the answer: skip them (CPU on phones)
  const maxLag = Math.min(trimmed.length - 2, Math.ceil(sampleRate / MIN_FREQUENCY_HZ) + 1);
  if (maxLag < 3) return -1;
  const nsdf = computeNsdf(trimmed, maxLag);
  const candidates = keyMaxima(nsdf).map((i) => interpolatePeak(nsdf, i));
  if (candidates.length === 0) return -1;

  const best = Math.max(...candidates.map(([, h]) => h));
  const chosen = candidates.find(([, h]) => h >= PEAK_TOLERANCE * best);
  if (!chosen || chosen[1] < MIN_CLARITY) return -1;

  const frequency = sampleRate / chosen[0];
  if (!Number.isFinite(frequency) || frequency < MIN_FREQUENCY_HZ || frequency > MAX_FREQUENCY_HZ) {
    return -1;
  }
  return frequency;
};

/**
 * Converts a frequency in Hz to a MIDI note number.
 *
 * Uses the standard formula: `MIDI = 69 + 12 * log2(freq / 440)`
 * where MIDI 69 = A4 = 440 Hz.
 *
 * The result is a float; use `Math.round()` to get the nearest semitone.
 *
 * @param frequency - Frequency in Hz (must be > 0).
 * @returns MIDI note number as a float.
 */
export const freqToMidi = (frequency: number): number => {
  return 69 + 12 * Math.log2(frequency / 440);
};

/**
 * One analysis frame to a pitch: silence gate, autocorrelation and MIDI note. Returns `null`
 * for silence or an unpitched frame.
 */
export const detectPitch = (buffer: Float32Array, sampleRate: number): PitchResult | null => {
  const volume = computeRMS(buffer);
  if (volume < MIN_PITCH_RMS) return null;
  const frequency = autoCorrelate(buffer, sampleRate);
  if (frequency === -1) return null;
  return { frequency, note: freqToMidi(frequency), volume };
};
