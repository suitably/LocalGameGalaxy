import { describe, expect, it } from 'vitest';
import { INITIAL_KNIFFEL_STATE, isBonusTaken, kniffelReducer } from './kniffelReducer';
import type { KniffelAction, KniffelState } from './types';

const play = (s: KniffelState, ...actions: KniffelAction[]) => actions.reduce(kniffelReducer, s);
const roll = (...dice: number[]): KniffelAction => ({ type: 'ROLL_DICE', dice });
const BONUS: KniffelAction = { type: 'SCORE_CATEGORY', category: 'kniffel_bonus', score: 50 };

/** Player 1 has a scored five of a kind and just rolled another one on the first roll. */
const secondKniffel = play(
  INITIAL_KNIFFEL_STATE,
  roll(6, 6, 6, 6, 6),
  { type: 'SCORE_CATEGORY', category: 'kniffel', score: 50 },
  roll(1, 2, 3, 4, 6),
  { type: 'SCORE_CATEGORY', category: 'chance', score: 16 },
  roll(3, 3, 3, 3, 3),
);

describe('Kniffel: the roll that paid the bonus is the one that is scored (#1676)', () => {
  it('takes no more rolls or holds, so the bonus is not paid twice in a turn', () => {
    const taken = play(secondKniffel, BONUS);
    expect(isBonusTaken(taken)).toBe(true);
    expect(play(taken, roll(3, 3, 3, 3, 4))).toBe(taken);
    expect(play(taken, { type: 'TOGGLE_HOLD_DIE', index: 0 })).toBe(taken);
    expect(play(taken, BONUS)).toBe(taken);
  });

  it('lets the next player roll once a box is filled, and rolls again after an undo', () => {
    const scored = play(secondKniffel, BONUS, {
      type: 'SCORE_CATEGORY',
      category: 'threes',
      score: 15,
    });
    expect(scored).toMatchObject({ activePlayerIndex: 1, rollCount: 0 });
    expect(play(scored, roll(1, 1, 1, 1, 1)).rollCount).toBe(1);
    const undone = play(secondKniffel, BONUS, { type: 'UNDO_MOVE' });
    expect(play(undone, roll(3, 3, 3, 3, 4)).rollCount).toBe(2);
  });
});
