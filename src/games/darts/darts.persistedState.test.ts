import { describe, it, expect } from 'vitest';
import { parseDartsState } from './useDartsGame';

const players = [
  { id: '1', name: 'A' },
  { id: '2', name: 'B' },
];

describe('darts audit', () => {
  it('LA-D1: persisted currentPlayerIndex outside the roster is repaired (addThrow reads players[index].id)', () => {
    const s = parseDartsState({
      settings: { mode: '501', doubleOut: true },
      players,
      currentPlayerIndex: 5,
    });
    expect(s!.currentPlayerIndex).toBeGreaterThanOrEqual(0);
    expect(s!.currentPlayerIndex).toBeLessThan(players.length);
  });
});
