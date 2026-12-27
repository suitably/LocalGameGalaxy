import { describe, expect, it } from 'vitest';
import { createEmptyScores, INITIAL_KNIFFEL_STATE, kniffelReducer } from './kniffelReducer';
import type { KniffelAction, KniffelScores, KniffelState } from './types';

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

  it('gives no turn to a player whose sheet is full', () => {
    const s = play(
      withScores({ ...FULL, ones: null, twos: null }, FULL, { ...FULL, sixes: null }),
      { type: 'ROLL_DICE', dice: [1, 1, 2, 3, 4] },
      { type: 'SCORE_CATEGORY', category: 'ones', score: 2 },
    );
    expect(s.activePlayerIndex).toBe(2);
  });
});
