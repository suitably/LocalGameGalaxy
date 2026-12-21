import { describe, it, expect } from 'vitest';
import { wordleEngine } from './wordleEngine';

describe('wordle audit', () => {
  it('updateStats keeps lastCompletedDate when a practice/duel game (no dateKey) finishes', () => {
    const prev = {
      ...wordleEngine.getInitialStats(),
      played: 1,
      wins: 1,
      currentStreak: 1,
      maxStreak: 1,
      lastCompletedDate: '2026-01-01',
    };
    const next = wordleEngine.updateStats(prev, true, 3, undefined);
    expect(next.lastCompletedDate).toBe('2026-01-01');
  });

  it('share text for practice mode is not labelled "Duel"', () => {
    const grid = wordleEngine.generateShareGrid([], false, 'practice', '2026-01-01');
    expect(grid).not.toContain('Duel');
  });
});
