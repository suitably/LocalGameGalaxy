import { describe, it, expect } from 'vitest';
import { knisterRoomReducer, INITIAL_KNISTER_ROOM } from './knisterRoom';
import { createEmptyGrid } from './knisterScoring';

const players = [
  { id: 'a', name: 'A', grid: createEmptyGrid(), isFilled: false },
  { id: 'b', name: 'B', grid: createEmptyGrid(), isFilled: false },
];

describe('knister audit', () => {
  it('LA-N1: room ROLL with impossible dice (sum outside 2..12) is rejected instead of deadlocking the round', () => {
    const s = knisterRoomReducer(
      { ...INITIAL_KNISTER_ROOM, hostId: 'a', players },
      { type: 'ROLL', die1: 0, die2: 0 },
    );
    expect(s.currentRoll).toBeNull();
  });
});
