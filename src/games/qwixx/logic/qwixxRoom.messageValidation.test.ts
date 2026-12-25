import { describe, expect, it } from 'vitest';
import { INITIAL_QWIXX_ROOM, qwixxRoomReducer } from './qwixxRoom';

const started = qwixxRoomReducer(INITIAL_QWIXX_ROOM, {
  type: 'START',
  hostId: 'a',
  gameId: 'g1',
  players: [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ],
});

describe('qwixx room audit 2', () => {
  it('LR-7: ROLL with dice outside 1..6 is not put on the table', () => {
    const bad = { white1: 9, white2: 0, red: 1, yellow: 1, green: 1, blue: 1.5 };
    const next = qwixxRoomReducer(started, { type: 'ROLL', dice: bad });
    expect(next.rolled).toBe(false);
  });

  it('LR-8: a REPORT with NaN or negative totals is not stored', () => {
    const next = qwixxRoomReducer(started, {
      type: 'REPORT',
      playerId: 'a',
      summary: { total: NaN, misses: -3, locked: [] },
    });
    expect(next.boards.a).toBeUndefined();
  });
});
