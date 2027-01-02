import { describe, expect, it } from 'vitest';
import { createEmptyScores, INITIAL_KNIFFEL_STATE, kniffelReducer } from './kniffelReducer';
import type { KniffelAction, KniffelCategory, KniffelScores, KniffelState } from './types';

// A roll fills an empty box; only a score typed in by hand can be corrected (#1674).

const play = (s: KniffelState, ...actions: KniffelAction[]) => actions.reduce(kniffelReducer, s);

const withScores = (...sheets: Partial<KniffelScores>[]): KniffelState => ({
  ...INITIAL_KNIFFEL_STATE,
  players: sheets.map((scores, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    scores: { ...createEmptyScores(), ...scores },
  })),
});

const enter = (category: KniffelCategory, score: number): KniffelAction => ({
  type: 'SCORE_CATEGORY',
  category,
  score,
});

const FULL: KniffelScores = {
  ...createEmptyScores(),
  ones: 1,
  twos: 2,
  threes: 3,
  fours: 4,
  fives: 5,
  sixes: 6,
  three_of_a_kind: 0,
  four_of_a_kind: 0,
  full_house: 0,
  small_straight: 0,
  large_straight: 0,
  kniffel: 0,
  chance: 11,
};

describe('Kniffel: a filled box', () => {
  it('is not scored again with rolled dice, and the turn stays', () => {
    const rolled = play(withScores({ chance: 11 }, {}), {
      type: 'ROLL_DICE',
      dice: [6, 6, 6, 6, 5],
    });
    expect(play(rolled, { type: 'SCORE_CATEGORY', category: 'chance', score: 29 })).toBe(rolled);
    const other = play(rolled, { type: 'SCORE_CATEGORY', category: 'sixes', score: 24 });
    expect(other.players[0].scores).toMatchObject({ chance: 11, sixes: 24 });
    expect(other.activePlayerIndex).toBe(1);
  });

  it('can be corrected by hand without a roll', () => {
    const s = play(withScores({ chance: 11 }, {}), {
      type: 'SCORE_CATEGORY',
      category: 'chance',
      score: 12,
    });
    expect(s.players[0].scores.chance).toBe(12);
  });

  it('corrected by hand keeps the turn, and undo takes only the correction back (#2688)', () => {
    const before = play(withScores({}, {}), enter('chance', 20), enter('chance', 15));
    const s = play(before, enter('chance', 22));
    expect(s.players.map((p) => p.scores.chance)).toEqual([22, 15]);
    expect(s.activePlayerIndex).toBe(0);
    expect(play(s, { type: 'UNDO_MOVE' })).toEqual(before);
    // The turn still has its own entry to make, also after a second correction.
    expect(play(s, enter('chance', 23), enter('ones', 3)).activePlayerIndex).toBe(1);
  });

  it('corrected after a bonus keeps the turn', () => {
    const s = play(
      withScores({}, {}),
      enter('kniffel', 50),
      enter('chance', 15),
      enter('kniffel_bonus', 50),
      enter('kniffel', 0),
    );
    expect(s.activePlayerIndex).toBe(0);
  });

  it('corrected by a player who was switched back to gives the turn to who had it', () => {
    const third = play(withScores({}, {}, {}), enter('chance', 20), enter('chance', 15));
    expect(third.activePlayerIndex).toBe(2);
    for (const index of [0, 1]) {
      const s = play(third, { type: 'SWITCH_PLAYER', index }, enter('chance', 22));
      expect(s.players[index].scores.chance).toBe(22);
      expect(s.activePlayerIndex).toBe(2);
    }
  });

  it('corrected on a full sheet gives the turn to a player with an open box', () => {
    const s = play(
      withScores({ ...FULL, chance: null }, { ones: 3 }),
      enter('chance', 20),
      { type: 'SWITCH_PLAYER', index: 0 },
      enter('chance', 22),
    );
    expect(s.activePlayerIndex).toBe(1);
  });

  it('gives no turn to a player whose sheet is full', () => {
    const s = play(
      withScores({ ...FULL, ones: null, twos: null }, FULL, { ...FULL, sixes: null }),
      { type: 'ROLL_DICE', dice: [1, 1, 2, 3, 4] },
      { type: 'SCORE_CATEGORY', category: 'ones', score: 2 },
    );
    expect(s.activePlayerIndex).toBe(2);
  });
});
