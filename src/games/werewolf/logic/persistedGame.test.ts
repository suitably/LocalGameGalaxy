import { describe, it, expect } from 'vitest';
import { isSavedGameData } from './persistedGame';

describe('isSavedGameData', () => {
  it('accepts a real saved value', () => {
    const saved = {
      state: { phase: 'NIGHT', round: 2, players: [{ id: 'a' }] },
      savedAt: '2026-01-01T00:00:00.000Z',
    };
    expect(isSavedGameData(JSON.parse(JSON.stringify(saved)))).toBe(true);
  });
  it('accepts an older save without savedAt, phase or round', () => {
    expect(isSavedGameData({ state: { players: [] } })).toBe(true);
  });
  it('rejects null, arrays and wrong types', () => {
    for (const v of [
      null,
      [],
      'x',
      1,
      {},
      { state: null, savedAt: 's' },
      { state: { phase: 'A', round: 1, players: 'x' }, savedAt: 's' },
    ]) {
      expect(isSavedGameData(v)).toBe(false);
    }
  });
});
