import { describe, expect, it } from 'vitest';
import { normalizeWord } from './wordleEngine';

describe('normalizeWord', () => {
  it('folds umlauts so duel words and typed letters are not rejected', () => {
    expect(normalizeWord('MÄDEL')).toBe('MAEDE');
    expect(normalizeWord('ä')).toBe('AE');
    expect(normalizeWord('  hello!  ')).toBe('HELLO');
  });
});
