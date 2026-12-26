import { describe, expect, it } from 'vitest';
import {
  INITIAL_KNISTER_ROOM,
  knisterRoomReducer,
  type KnisterRoomAction,
  type KnisterRoomState,
} from './knisterRoom';

const rolled = (): KnisterRoomState =>
  knisterRoomReducer(
    knisterRoomReducer(INITIAL_KNISTER_ROOM, {
      type: 'START',
      hostId: 'a',
      players: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
    }),
    { type: 'ROLL', die1: 1, die2: 2 },
  );

describe('knister room audit 2', () => {
  it('LR-5: PLACE outside the 5x5 grid is ignored instead of crashing the host', () => {
    const s = rolled();
    for (const [row, col] of [
      [9, 0],
      [-1, 0],
      [0, 9],
      [1.5, 0],
    ]) {
      expect(() => knisterRoomReducer(s, { type: 'PLACE', row, col, playerId: 'a' })).not.toThrow();
    }
  });

  it('LR-6: a PLACE message carrying an extra `value` cannot write another number than the roll', () => {
    const s = rolled();
    const sneaky = { type: 'PLACE', row: 0, col: 0, playerId: 'a', value: 12 } as KnisterRoomAction;
    const next = knisterRoomReducer(s, sneaky);
    expect(next.players[0].grid[0][0]).toBe(3);
  });
});
