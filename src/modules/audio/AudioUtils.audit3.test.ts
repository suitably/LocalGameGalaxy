import { describe, expect, it } from 'vitest';
import { autoCorrelate } from './AudioUtils';

const SR = 44100;
const tone = (f0: number, amps: number[], size = 2048): Float32Array => {
  const b = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    let v = 0;
    amps.forEach((a, k) => (v += a * Math.sin((2 * Math.PI * f0 * (k + 1) * i) / SR)));
    b[i] = 0.3 * v;
  }
  return b;
};

describe('autoCorrelate octave fix (audit 3)', () => {
  // A low male voice through a phone microphone: the fundamental is weaker than the 2nd harmonic.
  it.each([110, 98, 130.81])(
    'keeps the fundamental %f Hz when the 2nd harmonic dominates',
    (f0) => {
      const hz = autoCorrelate(tone(f0, [0.15, 1, 0.3]), SR);
      expect(Math.abs(12 * Math.log2(hz / f0))).toBeLessThan(0.5);
    },
  );
});
