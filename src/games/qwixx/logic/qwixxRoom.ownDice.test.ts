import { describe, expect, it } from 'vitest';
import {
  INITIAL_QWIXX_ROOM,
  qwixxRoomAllows,
  qwixxRoomReducer,
  type QwixxRoomAction,
  type QwixxRoomState,
} from './qwixxRoom';
import type { RowColor } from './types';

// Real dice on the table: the devices only keep the sheets (#2615).

const run = (state: QwixxRoomState, ...actions: QwixxRoomAction[]) =>
  actions.reduce(qwixxRoomReducer, state);
const started = (ownDice: boolean) =>
  run(INITIAL_QWIXX_ROOM, {
    type: 'START',
    hostId: 'a',
    gameId: 'g1',
    ownDice,
    players: [
      { id: 'a', name: 'Anna' },
      { id: 'b', name: 'Ben' },
    ],
  });
const done = (playerId: string): QwixxRoomAction => ({ type: 'DONE', playerId });
const report = (playerId: string, misses: number, locked: RowColor[] = []): QwixxRoomAction => ({
  type: 'REPORT',
  playerId,
  summary: { total: 0, misses, locked },
});
const dice = { white1: 1, white2: 2, red: 3, yellow: 4, green: 5, blue: 6 };

describe('Qwixx in a party room with own dice', () => {
  it('everyone can cross at once, and the next turn opens by itself', () => {
    let s = started(true);
    expect(s).toMatchObject({ rolled: true, rollNo: 1, rollerIndex: 0 });
    s = run(s, done('a'));
    expect(s).toMatchObject({ rolled: true, rollNo: 1, done: ['a'] });
    s = run(s, done('b'));
    expect(s).toMatchObject({ rolled: true, rollNo: 2, rollerIndex: 1, done: [] });
    expect(run(s, { type: 'ROLL', dice })).toBe(s);
  });

  it('a row closed in a turn is closed for the next one', () => {
    let s = run(started(true), report('a', 0, ['red']));
    expect(s.closedBefore).toEqual([]);
    s = run(s, done('a'), done('b'));
    expect(s.closedBefore).toEqual(['red']);
  });

  it('the game ends with the turn, and goes on when the last miss is taken back', () => {
    let s = run(started(true), report('a', 4));
    expect(s.isGameOver).toBe(false);
    s = run(s, done('a'), done('b'));
    expect(s).toMatchObject({ isGameOver: true, rolled: false });
    expect(run(s, report('a', 3))).toMatchObject({ isGameOver: false, rolled: true });
    const again = run(s, { type: 'NEW_GAME', gameId: 'g2' });
    expect(again).toMatchObject({ ownDice: true, rolled: true, isGameOver: false });
  });

  it('can be switched during the game', () => {
    const own: QwixxRoomAction = { type: 'OWN_DICE', ownDice: true };
    const app: QwixxRoomAction = { type: 'OWN_DICE', ownDice: false };
    expect(run(started(false), own)).toMatchObject({ rolled: true, rollerIndex: 0 });
    const rolled = run(started(false), { type: 'ROLL', dice }, done('b'));
    expect(run(rolled, own)).toMatchObject({ rolled: true, rollNo: 1, done: ['b'] });
    const back = run(started(true), done('b'), app);
    expect(back).toMatchObject({ rolled: false, done: [], rollerIndex: 0 });
    expect(run(back, { type: 'ROLL', dice })).toMatchObject({ rolled: true, dice });
    expect(qwixxRoomAllows(back, own, 'b')).toBe(false);
    expect(qwixxRoomAllows(back, own, 'a')).toBe(true);
  });
});
