import { describe, expect, it } from 'vitest';
import {
  INITIAL_KNIFFEL_ROOM,
  kniffelRoomAllows,
  kniffelRoomReducer,
  type KniffelRoomAction,
  type KniffelRoomState,
} from './kniffelRoom';
import { getTotalScore, manualScores } from './kniffelScoring';
import type { KniffelCategory } from './types';

// Real dice on the table: the devices only keep the sheet (#2615).

const run = (state: KniffelRoomState, ...actions: KniffelRoomAction[]) =>
  actions.reduce(kniffelRoomReducer, state);
const started = (ownDice: boolean) =>
  run(INITIAL_KNIFFEL_ROOM, {
    type: 'START',
    hostId: 'a',
    ownDice,
    players: [
      { id: 'a', name: 'Anna' },
      { id: 'b', name: 'Ben' },
    ],
  });
const score = (category: KniffelCategory, points: number): KniffelRoomAction => ({
  type: 'SCORE',
  category,
  score: points,
});

describe('Kniffel in a party room with own dice', () => {
  it('a score is entered without a roll and passes the turn on', () => {
    const s = run(started(true), score('full_house', 25));
    expect(s.players[0].scores.full_house).toBe(25);
    expect(s.activePlayerIndex).toBe(1);
    const app = started(false);
    expect(run(app, score('full_house', 25))).toBe(app);
  });

  it('takes only scores five dice can give', () => {
    const s = started(true);
    for (const [category, points] of [
      ['ones', 6],
      ['fives', 12],
      ['full_house', 30],
      ['chance', 4],
      ['chance', 31],
      ['kniffel_bonus', 50],
    ] as const)
      expect(run(s, score(category, points))).toBe(s);
    expect(manualScores('fours')).toEqual([0, 4, 8, 12, 16, 20]);
    expect(run(s, score('chance', 30)).players[0].scores.chance).toBe(30);
    expect(run(s, score('kniffel', 0)).players[0].scores.kniffel).toBe(0);
  });

  it('a filled box is corrected on the own turn, which goes on', () => {
    let s = run(started(true), score('chance', 20), score('ones', 3), score('chance', 22));
    expect(s.players[0].scores.chance).toBe(22);
    expect(s.activePlayerIndex).toBe(0);
    s = run(s, score('sixes', 18));
    expect(s.activePlayerIndex).toBe(1);
  });

  it('a further five of a kind counts as a bonus and keeps the turn', () => {
    const s = run(
      started(true),
      { type: 'RULES', rules: 'international' },
      score('kniffel', 50),
      score('ones', 0),
      score('kniffel_bonus', 50),
    );
    expect(s.activePlayerIndex).toBe(0);
    expect(getTotalScore({ ...s.players[0].scores }, s.rules)).toBe(150);
  });

  it('the last entry is taken back by who made it, until the next one', () => {
    const s = run(started(true), score('chance', 20));
    expect(kniffelRoomAllows(s, { type: 'UNDO' }, 'a')).toBe(true);
    expect(kniffelRoomAllows(s, { type: 'UNDO' }, 'b')).toBe(false);
    const undone = run(s, { type: 'UNDO', tableNo: s.tableNo });
    expect(undone).toMatchObject({ activePlayerIndex: 0, moveHistory: [] });
    expect(undone.players[0].scores.chance).toBeNull();
    // Ben's entry came first: Anna's undo was meant for her own.
    const next = run(s, score('ones', 3));
    expect(run(next, { type: 'UNDO', tableNo: s.tableNo })).toBe(next);
    expect(kniffelRoomAllows(next, { type: 'UNDO' }, 'a')).toBe(false);
  });

  it('the last entry of the game can be taken back too', () => {
    const boxes = Object.keys(started(true).players[0].scores).filter((k) => k !== 'kniffel_bonus');
    const s = boxes.reduce(
      (state, box) =>
        run(state, score(box as KniffelCategory, 0), score(box as KniffelCategory, 0)),
      started(true),
    );
    expect(s.isGameOver).toBe(true);
    expect(run(s, { type: 'UNDO' })).toMatchObject({ isGameOver: false, activePlayerIndex: 1 });
  });

  it('can be switched during the game: the throw goes, the sheets stay', () => {
    const s = run(
      started(false),
      { type: 'ROLL', dice: [1, 1, 1, 2, 2] },
      score('full_house', 25),
      { type: 'ROLL', dice: [6, 6, 6, 6, 6] },
      { type: 'HOLD', index: 0 },
    );
    const own = run(s, { type: 'OWN_DICE', ownDice: true });
    expect(own).toMatchObject({
      rollCount: 0,
      activePlayerIndex: 1,
      heldDice: Array(5).fill(false),
    });
    expect(own.players[0].scores.full_house).toBe(25);
    // The entry made with the app's dice stays.
    expect(run(own, { type: 'UNDO' })).toBe(own);
    // A roll still on its way was for the old table.
    expect(run(own, { type: 'ROLL', dice: [1, 2, 3, 4, 5], tableNo: s.tableNo })).toBe(own);
    expect(run(own, { type: 'NEW_GAME' }).ownDice).toBe(true);
    expect(kniffelRoomAllows(s, { type: 'OWN_DICE', ownDice: true }, 'b')).toBe(false);
  });

  it('a guest whose older app still rolls is not stuck', () => {
    const s = run(started(true), { type: 'ROLL', dice: [6, 6, 1, 2, 3] }, score('sixes', 12));
    expect(s.players[0].scores.sixes).toBe(12);
    expect(s.activePlayerIndex).toBe(1);
  });
});
