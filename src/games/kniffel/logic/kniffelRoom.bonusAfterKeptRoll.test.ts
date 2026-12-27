import { describe, expect, it } from 'vitest';
import { kniffelRoomReducer, INITIAL_KNIFFEL_ROOM, type KniffelRoomState } from './kniffelRoom';

const start = (): KniffelRoomState =>
  kniffelRoomReducer(INITIAL_KNIFFEL_ROOM, {
    type: 'START',
    hostId: 'a',
    players: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ],
  });

describe('Kniffel bonus after keeping the roll (audit 3)', () => {
  it('one five of a kind pays the bonus once, even when all dice are held and re-rolled', () => {
    let s = start();
    // A: Kniffel scored in an earlier turn.
    s = kniffelRoomReducer(s, { type: 'ROLL', dice: [6, 6, 6, 6, 6] });
    s = kniffelRoomReducer(s, { type: 'SCORE', category: 'kniffel', score: 50 });
    // B: anything.
    s = kniffelRoomReducer(s, { type: 'ROLL', dice: [1, 2, 3, 4, 6] });
    s = kniffelRoomReducer(s, { type: 'SCORE', category: 'chance', score: 16 });
    // A: second five of a kind on roll 1 -> bonus once.
    s = kniffelRoomReducer(s, { type: 'ROLL', dice: [5, 5, 5, 5, 5] });
    s = kniffelRoomReducer(s, { type: 'SCORE', category: 'kniffel_bonus', score: 1 });
    expect(s.players[0].scores.kniffel_bonus).toBe(1);
    // Hold all five, roll again (held dice stay) and claim again.
    for (let i = 0; i < 5; i++) s = kniffelRoomReducer(s, { type: 'HOLD', index: i });
    s = kniffelRoomReducer(s, { type: 'ROLL', dice: [1, 1, 1, 1, 1] });
    expect(s.dice).toEqual([5, 5, 5, 5, 5]);
    s = kniffelRoomReducer(s, { type: 'SCORE', category: 'kniffel_bonus', score: 1 });
    expect(s.players[0].scores.kniffel_bonus).toBe(1);
  });
});
