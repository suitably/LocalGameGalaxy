import { describe, expect, it } from 'vitest';
import { normalizeWord } from './wordleEngine';

describe('wordle engine (audit3)', () => {
  it('LX-11: normalizeWord folds a decomposed umlaut like a precomposed one', () => {
    expect(normalizeWord('Ma\u0308del')).toBe(normalizeWord('Mädel'));
  });
});
