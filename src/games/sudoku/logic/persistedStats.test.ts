import { describe, it, expect } from 'vitest';
import { isSudokuStats } from './persistedStats';

describe('isSudokuStats', () => {
  it('accepts a real saved value', () => {
    expect(
      isSudokuStats({
        played: 3,
        completed: 1,
        bestTime: { easy: 120, medium: null, hard: null, expert: null },
      }),
    ).toBe(true);
  });
  it('rejects null, arrays and wrong types', () => {
    for (const v of [
      null,
      [],
      'x',
      1,
      {},
      { played: 1, completed: 1 },
      { played: '1', completed: 1, bestTime: {} },
    ]) {
      expect(isSudokuStats(v)).toBe(false);
    }
  });
});
