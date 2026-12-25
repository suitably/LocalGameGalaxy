import { describe, expect, it } from 'vitest';
import {
  INITIAL_QWIXX_ROOM,
  qwixxRoomReducer,
  rowsToLock,
  summarizeSheet,
  type QwixxRoomAction,
  type QwixxRoomState,
} from './qwixxRoom';
import { createInitialSheet, INITIAL_DICE, INITIAL_STATE, qwixxReducer } from './qwixxReducer';
import type { PlayerSheet, RowColor } from './types';

// Several players may close the same row with the same white sum (#1673).

const run = (s: QwixxRoomState, ...actions: QwixxRoomAction[]) =>
  actions.reduce(qwixxRoomReducer, s);
const ROLL: QwixxRoomAction = { type: 'ROLL', dice: { ...INITIAL_DICE, white1: 6, white2: 6 } };
const done = (playerId: string): QwixxRoomAction => ({ type: 'DONE', playerId });
const report = (playerId: string, sheet: PlayerSheet): QwixxRoomAction => ({
  type: 'REPORT',
  playerId,
  summary: summarizeSheet(sheet),
});
const cross = (sheet: PlayerSheet, color: RowColor, number: number): PlayerSheet =>
  qwixxReducer({ ...INITIAL_STATE, mySheet: sheet }, { type: 'CROSS_NUMBER', color, number })
    .mySheet;

const started = run(INITIAL_QWIXX_ROOM, {
  type: 'START',
  hostId: 'a',
  gameId: 'g1',
  players: [
    { id: 'a', name: 'Anna' },
    { id: 'b', name: 'Ben' },
  ],
});
const almost: PlayerSheet = {
  ...createInitialSheet(),
  red: { crossed: [2, 3, 4, 5, 6], isLocked: false },
};
const closed = cross(almost, 'red', 12);

describe('a Qwixx row closed by one player during a roll', () => {
  it('stays open for the others until they are done with that roll', () => {
    let s = run(started, ROLL, report('a', closed), done('a'));
    expect(rowsToLock(almost, s, 'b')).toEqual([]);
    const ben = cross(almost, 'red', 12);
    expect(summarizeSheet(ben)).toEqual(summarizeSheet(closed));
    s = run(s, done('b'));
    expect(rowsToLock(almost, s, 'b')).toEqual(['red']);
  });

  it('is locked at once for a player who is done, and for everyone in the next roll', () => {
    let s = run(started, ROLL, done('b'), report('a', closed));
    expect(rowsToLock(almost, s, 'b')).toEqual(['red']);
    s = run(s, done('a'), ROLL);
    expect(rowsToLock(almost, s, 'b')).toEqual(['red']);
  });

  it('ends the game only when everyone is done with the last roll', () => {
    const both = cross(
      { ...closed, blue: { crossed: [12, 11, 10, 9, 8], isLocked: false } },
      'blue',
      2,
    );
    let s = run(started, ROLL, report('a', both), done('a'));
    expect(s.isGameOver).toBe(false);
    s = run(s, done('b'));
    expect(s.isGameOver).toBe(true);
    expect(run(s, ROLL)).toBe(s);
  });
});
