import { describe, it, expect } from 'vitest';
import { autoCorrelate } from './AudioUtils';

const tone = (f: number, sr: number, harm: boolean, n = 2048) => {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = Math.sin((2 * Math.PI * f * i) / sr);
    if (harm)
      v += 0.6 * Math.sin((4 * Math.PI * f * i) / sr) + 0.4 * Math.sin((6 * Math.PI * f * i) / sr);
    b[i] = (0.5 * v) / (harm ? 2 : 1);
  }
  return b;
};
describe('autoCorrelate high notes', () => {
  it('reports the fundamental for piano notes C6..C8 (sine, 44.1 kHz)', () => {
    const bad: string[] = [];
    for (let midi = 84; midi <= 108; midi++) {
      const f = 440 * 2 ** ((midi - 69) / 12);
      const r = autoCorrelate(tone(f, 44100, false), 44100);
      if (r < 0 || Math.abs(r / f - 1) > 0.03) bad.push(`${midi}:${f.toFixed(0)}->${r.toFixed(0)}`);
    }
    expect(bad).toEqual([]);
  });
});
