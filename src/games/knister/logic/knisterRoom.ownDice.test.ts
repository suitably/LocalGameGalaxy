import { describe, expect, it } from 'vitest';
import {
  INITIAL_KNISTER_ROOM,
  knisterRoomAllows,
  knisterRoomReducer,
  type KnisterRoomAction,
  type KnisterRoomState,
} from './knisterRoom';

// Real dice on the table: the devices only keep the sheets (#2615).

const run = (state: KnisterRoomState, ...actions: KnisterRoomAction[]) =>
  actions.reduce(knisterRoomReducer, state);
const started = (ownDice: boolean) =>
  run(INITIAL_KNISTER_ROOM, {
    type: 'START',
    hostId: 'a',
    ownDice,
    players: ['a', 'b', 'c'].map((id) => ({ id, name: id })),
  });
const place = (playerId: string, col: number): KnisterRoomAction => ({
  type: 'PLACE',
  row: 0,
  col,
  playerId,
});
const sum = (value: number, rollCount: number): KnisterRoomAction => ({
  type: 'SUM',
  sum: value,
  rollCount,
});

describe('Knister in a party room with own dice', () => {
  it('an entered sum counts for everybody, like a roll', () => {
    let s = run(started(true), sum(9, 0));
    expect(s).toMatchObject({ rollCount: 1, currentRoll: { sum: 9 } });
    s = run(s, place('a', 0), place('b', 1), place('c', 2));
    expect(s.players.map((p, i) => p.grid[0][i])).toEqual([9, 9, 9]);
    expect(s).toMatchObject({ currentRoll: null, placed: [], rollCount: 1 });
    expect(run(s, sum(4, 1)).rollHistory.map((r) => r.sum)).toEqual([4, 9]);
  });

  it('two players entering the same throw make one round', () => {
    const s = run(started(true), sum(9, 0));
    expect(run(s, sum(9, 0))).toBe(s);
    expect(run(s, sum(8, 0))).toBe(s);
  });

  it('a mistyped sum is corrected, whoever placed it chooses the cell again', () => {
    let s = run(started(true), sum(5, 0), place('a', 0), place('b', 0), place('c', 0));
    s = run(s, sum(9, 1), place('a', 1), { type: 'SKIP', playerId: 'c' }, sum(8, 2));
    expect(s).toMatchObject({ rollCount: 2, currentRoll: { sum: 8 }, placed: ['c'] });
    expect(s.rollHistory.map((r) => r.sum)).toEqual([8, 5]);
    // The skipped player's earlier cell stays.
    expect(s.players.map((p) => p.grid[0].slice(0, 2))).toEqual(Array(3).fill([5, null]));
    // A cell chosen for the 9 that arrives now does not get the 8.
    expect(run(s, { ...place('b', 1), sum: 9 } as KnisterRoomAction)).toBe(s);
    s = run(s, place('a', 2), place('b', 1));
    expect(s.currentRoll).toBeNull();
    expect(s.players[0].grid[0]).toEqual([5, null, 8, null, null]);
  });

  it('takes only sums two dice can show, and only with own dice', () => {
    const s = started(true);
    for (const bad of [1, 13, 2.5, NaN]) expect(run(s, sum(bad, 0))).toBe(s);
    expect(run(s, { type: 'ROLL', die1: 1, die2: 2 })).toBe(s);
    const app = started(false);
    expect(run(app, sum(7, 0))).toBe(app);
  });

  it('can be switched during the game; a roll someone placed is played to the end', () => {
    const on: KnisterRoomAction = { type: 'OWN_DICE', ownDice: true };
    const rolled = run(started(false), { type: 'ROLL', die1: 3, die2: 4 });
    expect(run(rolled, on)).toMatchObject({ currentRoll: null, rollCount: 0, rollHistory: [] });
    const s = run(rolled, place('a', 0), on);
    expect(s).toMatchObject({ ownDice: true, currentRoll: { sum: 7 }, placed: ['a'] });
    expect(run(s, sum(8, 1))).toBe(s);
    expect(run(s, { type: 'NEW_GAME' }).ownDice).toBe(true);
  });

  it('only the host switches, every player enters sums', () => {
    const s = started(true);
    expect(knisterRoomAllows(s, { type: 'OWN_DICE', ownDice: false }, 'b')).toBe(false);
    expect(knisterRoomAllows(s, { type: 'OWN_DICE', ownDice: false }, 'a')).toBe(true);
    expect(knisterRoomAllows(s, sum(7, 0), 'b')).toBe(true);
    expect(knisterRoomAllows(s, sum(7, 0), 'stranger')).toBe(false);
  });
});
