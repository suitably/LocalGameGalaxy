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

    // Lowest supported note is E1 (MIDI 28, 41.2 Hz); in a 2048-sample frame its period fits
    // less than twice, so this is the floor, not a comfortable margin.
    it(`detects weak-fundamental voices E1..E4 in whole-tone steps at ${sampleRate} Hz`, () => {
      const bad: string[] = [];
      for (let midi = 28; midi <= 64; midi += 2) {
        const f = 440 * 2 ** ((midi - 69) / 12);
        const r = autoCorrelate(synth(f, sampleRate, [0.15, 1, 0.3]), sampleRate);
        if (r < 0 || Math.abs(r / f - 1) > 0.01)
          bad.push(`${midi}:${f.toFixed(1)}->${r.toFixed(1)}`);
      }
      expect(bad).toEqual([]);
    });

    // Cheap microphones add a DC offset; the frame mean is removed before the analysis.
    describe.each([0.2, -0.4])(`with a DC offset of %f at ${sampleRate} Hz`, (dc) => {
      const offset = (buf: Float32Array) => buf.map((v) => v + dc);
      it.each([110, 220, 440])('detects a %i Hz sine', (f) => {
        const r = autoCorrelate(offset(synth(f, sampleRate, [1])), sampleRate);
        expect(Math.abs(r / f - 1)).toBeLessThan(0.01);
      });
      it('detects a weak-fundamental voice at 147 Hz', () => {
        const r = autoCorrelate(offset(synth(147, sampleRate, [0.15, 1, 0.3])), sampleRate);
        expect(Math.abs(r / 147 - 1)).toBeLessThan(0.01);
      });
    });

    it(`returns -1 for silence with a DC offset at ${sampleRate} Hz and keeps the input`, () => {
      const buf = new Float32Array(SIZE).fill(0.3);
      expect(autoCorrelate(buf, sampleRate)).toBe(-1);
      expect(buf.every((v) => v === Math.fround(0.3))).toBe(true);
    });

    it(`returns -1 for silence and white noise at ${sampleRate} Hz`, () => {
      expect(autoCorrelate(new Float32Array(SIZE), sampleRate)).toBe(-1);
      let seed = 12345;
      const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
      for (let k = 0; k < 20; k++) {
        const noise = new Float32Array(SIZE).map(() => 0.3 * rand());
        expect(autoCorrelate(noise, sampleRate)).toBe(-1);
      }
    });
  }
});
