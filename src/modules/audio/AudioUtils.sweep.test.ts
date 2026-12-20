import { describe, expect, it } from 'vitest';
import { autoCorrelate } from './AudioUtils';

const SIZE = 2048;

const synth = (freq: number, sampleRate: number, harmonics: number[]): Float32Array => {
  const buf = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    let v = 0;
    harmonics.forEach((amp, h) => {
      v += amp * Math.sin((2 * Math.PI * freq * (h + 1) * i) / sampleRate);
    });
    buf[i] = 0.4 * v;
  }
  return buf;
};

describe('autoCorrelate sweep', () => {
  for (const sampleRate of [44100, 48000]) {
    it(`detects sine tones C2..C8 within 1 % at ${sampleRate} Hz`, () => {
      const bad: string[] = [];
      for (let midi = 36; midi <= 108; midi++) {
        const f = 440 * 2 ** ((midi - 69) / 12);
        const r = autoCorrelate(synth(f, sampleRate, [1]), sampleRate);
        if (r < 0 || Math.abs(r / f - 1) > 0.01)
          bad.push(`${midi}:${f.toFixed(1)}->${r.toFixed(1)}`);
      }
      expect(bad).toEqual([]);
    });

    it.each([220, 440])('detects the fundamental of a harmonic-rich %i Hz tone at %i', (f) => {
      const r = autoCorrelate(synth(f, sampleRate, [1, 0.6, 0.4]), sampleRate);
      expect(Math.abs(r / f - 1)).toBeLessThan(0.01);
    });

    // Low voice on a phone microphone: the 2nd harmonic dominates the weak fundamental.
    it.each([98, 147, 220])('detects a weak-fundamental voice at %i Hz', (f) => {
      const r = autoCorrelate(synth(f, sampleRate, [0.15, 1, 0.3]), sampleRate);
      expect(Math.abs(r / f - 1)).toBeLessThan(0.01);
    });
  }
});
