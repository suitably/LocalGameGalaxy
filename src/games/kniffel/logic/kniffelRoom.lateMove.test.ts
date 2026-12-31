import { describe, expect, it } from 'vitest';
import {
  INITIAL_KNIFFEL_ROOM,
  kniffelRoomReducer,
  type KniffelRoomAction,
  type KniffelRoomState,
} from './kniffelRoom';

// A move that arrives after the next throw or turn was made for other dice (#2269).

const run = (s: KniffelRoomState, ...actions: KniffelRoomAction[]) =>
  actions.reduce(kniffelRoomReducer, s);
const roll = (dice: number[], tableNo?: number): KniffelRoomAction => ({
  type: 'ROLL',
  dice,
  tableNo,
});
const started = run(INITIAL_KNIFFEL_ROOM, {
  type: 'START',
  hostId: 'a',
  players: ['a', 'b'].map((id) => ({ id, name: id })),
});
const LOW = [1, 1, 2, 3, 5];
const SIXES = [6, 6, 6, 6, 6];

describe('kniffel moves for another table', () => {
  it('drops a roll, a hold and a score made before the last throw', () => {
    const first = run(started, roll(LOW, started.tableNo));
    const second = run(first, roll(SIXES, first.tableNo));
    expect(second.dice).toEqual(SIXES);
    const { tableNo } = first;
    expect(run(second, roll(LOW, tableNo))).toBe(second);
    expect(run(second, { type: 'HOLD', index: 0, tableNo })).toBe(second);
    expect(run(second, { type: 'SCORE', category: 'sixes', score: 0, tableNo })).toBe(second);
  });

  it('takes several holds and then a roll of the same table', () => {
    const first = run(started, roll(SIXES));
    const { tableNo } = first;
    const holds = [0, 1].map((index): KniffelRoomAction => ({ type: 'HOLD', index, tableNo }));
    expect(run(first, ...holds, roll(LOW, tableNo)).dice).toEqual([6, 6, 2, 3, 5]);
  });

  it('takes the score after a bonus, which leaves the dice on the table', () => {
    const [anna, ben] = started.players;
    const players = [{ ...anna, scores: { ...anna.scores, kniffel: 50 } }, ben];
    const rolled = run({ ...started, players }, roll(SIXES));
    const { tableNo } = rolled;
    const next = run(
      rolled,
      { type: 'SCORE', category: 'kniffel_bonus', score: 50, tableNo },
      { type: 'SCORE', category: 'sixes', score: 30, tableNo },
    );
    expect(next.players[0].scores).toMatchObject({ kniffel_bonus: 1, sixes: 30 });
  });

  it('never uses a number twice: after a round of skips and in a new game', () => {
    const skipped = run(started, { type: 'SKIP', playerId: 'a' }, { type: 'SKIP', playerId: 'b' });
    expect(skipped.activePlayerIndex).toBe(started.activePlayerIndex);
    expect(run(skipped, roll(LOW, started.tableNo))).toBe(skipped);
    const again = run(started, { type: 'NEW_GAME' });
    expect(run(again, roll(LOW, started.tableNo))).toBe(again);
  });

  it('takes a move without a number, and goes on from a state without one', () => {
    const old = { ...run(started, roll(LOW)), tableNo: undefined };
    const next = run(old, roll(SIXES));
    expect(next).toMatchObject({ dice: SIXES, tableNo: 1 });
    expect(run(next, { type: 'SCORE', category: 'sixes', score: 30 }).activePlayerIndex).toBe(1);
  });
});
