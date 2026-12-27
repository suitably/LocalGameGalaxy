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

describe('qwixx room ROLL validation (audit 3)', () => {
  it('a Longo roll (d8, QwixxRoomPlayer maxDieValue 8) is put on the table', () => {
    const longoRoll = { white1: 8, white2: 7, red: 1, yellow: 2, green: 3, blue: 4 };
    const next = qwixxRoomReducer(started, { type: 'ROLL', dice: longoRoll });
    expect(next.rolled).toBe(true);
  });
});
