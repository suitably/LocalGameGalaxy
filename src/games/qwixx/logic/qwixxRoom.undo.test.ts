import { describe, expect, it } from 'vitest';
import {
  INITIAL_QWIXX_ROOM,
  qwixxRoomReducer,
  rowsToLock,
  rowsToRelease,
  summarizeSheet,
  type QwixxRoomState,
} from './qwixxRoom';
import { createInitialSheet, INITIAL_DICE, INITIAL_STATE, qwixxReducer } from './qwixxReducer';
import type { PlayerSheet, QwixxAction, RowColor } from './types';

// A mistake taken back on the own sheet is taken back in the room (#1385).

const dice = { ...INITIAL_DICE, white1: 5, white2: 2 };

const started = (): QwixxRoomState =>
  qwixxRoomReducer(INITIAL_QWIXX_ROOM, {
    type: 'START',
    hostId: 'a',
    gameId: 'g1',
    players: [
      { id: 'a', name: 'Anna' },
      { id: 'b', name: 'Ben' },
    ],
  });

const play = (sheet: PlayerSheet, ...actions: QwixxAction[]): PlayerSheet =>
  actions.reduce(qwixxReducer, { ...INITIAL_STATE, mySheet: sheet }).mySheet;

const cross = (color: RowColor, ...numbers: number[]): QwixxAction[] =>
  numbers.map((number) => ({ type: 'CROSS_NUMBER', color, number }));

const report = (state: QwixxRoomState, playerId: string, sheet: PlayerSheet) =>
  qwixxRoomReducer(state, { type: 'REPORT', playerId, summary: summarizeSheet(sheet) });

/** What a device does with the room's closed rows (`QwixxRoomPlayer`). */
const follow = (sheet: PlayerSheet, state: QwixxRoomState, myId: string): PlayerSheet =>
  play(
    sheet,
    ...rowsToLock(sheet, state, myId).map((color): QwixxAction => ({
      type: 'LOCK_ROW',
      color,
      byRoom: true,
    })),
    ...rowsToRelease(sheet, state, myId).map((color): QwixxAction => ({
      type: 'UNLOCK_ROW',
      color,
    })),
  );

const CLOSE_RED = cross('red', 2, 3, 4, 5, 6, 12);
const CLOSE_BLUE = cross('blue', 12, 11, 10, 9, 8, 2);

describe('a mistake taken back in a Qwixx room', () => {
  it('a fourth miss taken back lets the game go on where it was', () => {
    let state = qwixxRoomReducer(started(), { type: 'ROLL', dice });
    state = qwixxRoomReducer(state, { type: 'DONE', playerId: 'b' });
    const three = { ...createInitialSheet('Anna'), misses: 3 };
    const four = play(three, { type: 'ADD_MISS' });
    state = report(state, 'a', four);
    state = qwixxRoomReducer(state, { type: 'DONE', playerId: 'a' });
    expect(state.isGameOver).toBe(true);
    state = report(state, 'a', play(four, { type: 'REMOVE_MISS' }));
    expect(state).toMatchObject({ isGameOver: false, dice, rolled: false, rollerIndex: 1 });
    expect(qwixxRoomReducer(state, { type: 'ROLL', dice }).rolled).toBe(true);
  });

  it('the game stays over while another sheet still ends it', () => {
    const four = { ...createInitialSheet(), misses: 4 };
    let state = report(report(started(), 'a', four), 'b', four);
    state = report(state, 'a', play(four, { type: 'REMOVE_MISS' }));
    expect(state.isGameOver).toBe(true);
  });

  it('a second closed row taken back lets the game go on and opens it on the other sheets', () => {
    let ben = play(createInitialSheet('Ben'), ...CLOSE_RED);
    let state = report(started(), 'b', ben);
    let anna = follow(createInitialSheet('Anna'), state, 'a');
    anna = play(anna, ...CLOSE_BLUE);
    state = report(state, 'a', anna);
    expect(state.isGameOver).toBe(true);
    ben = follow(ben, state, 'b');
    expect(ben.blue.isLocked).toBe(true);

    anna = play(anna, { type: 'UNLOCK_ROW', color: 'blue' }, ...cross('blue', 2));
    state = report(state, 'a', anna);
    expect(state.isGameOver).toBe(false);
    ben = follow(ben, state, 'b');
    expect(ben.blue.isLocked).toBe(false);
    expect(ben.red.isLocked).toBe(true);
    anna = follow(anna, state, 'a');
    expect(anna.red.isLocked).toBe(true);
  });

  it('keeps a row locked that its player locked, or that a third player closed too', () => {
    const closed = play(createInitialSheet(), ...CLOSE_RED);
    const open = createInitialSheet();
    const tapped = play(open, { type: 'LOCK_ROW', color: 'red' });
    expect(rowsToRelease(tapped, started(), 'a')).toEqual([]);

    let state = report(report(started(), 'b', closed), 'c', closed);
    const followed = follow(open, state, 'a');
    state = report(state, 'b', play(closed, { type: 'UNLOCK_ROW', color: 'red' }));
    expect(rowsToRelease(followed, state, 'a')).toEqual([]);
    state = report(state, 'c', play(closed, { type: 'UNLOCK_ROW', color: 'red' }));
    expect(rowsToRelease(followed, state, 'a')).toEqual(['red']);
  });

  it('two players who closed the same row can both take it back', () => {
    let anna = play(createInitialSheet('Anna'), ...CLOSE_RED);
    let ben = play(createInitialSheet('Ben'), ...CLOSE_RED);
    let state = report(report(started(), 'a', anna), 'b', ben);
    // Ben reopens: Anna still has it closed, so the room locks it again for him.
    ben = follow(play(ben, { type: 'UNLOCK_ROW', color: 'red' }), state, 'b');
    expect(ben.red.isLocked).toBe(true);
    state = report(state, 'b', ben);
    anna = follow(play(anna, { type: 'UNLOCK_ROW', color: 'red' }), state, 'a');
    expect(anna.red.isLocked).toBe(false);
    state = report(state, 'a', anna);
    expect(follow(ben, state, 'b').red.isLocked).toBe(false);
  });

  it('a row reopened by taking back a bonus cross can be closed by its player afterwards', () => {
    let sheet = play(createInitialSheet('Anna', 'bonus'), ...cross('red', 8)); // crosses yellow 2
    sheet = play(sheet, { type: 'LOCK_ROW', color: 'yellow', byRoom: true }, ...cross('red', 8));
    expect(sheet.yellow).toMatchObject({ crossed: [], isLocked: false });
    sheet = play(sheet, ...cross('yellow', 2, 3, 4, 5, 6, 12));
    expect(summarizeSheet(sheet).locked).toEqual(['yellow']);
  });
});
