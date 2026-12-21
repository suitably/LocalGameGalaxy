import { describe, expect, it } from 'vitest';
import { kniffelReducer, INITIAL_KNIFFEL_STATE } from './kniffelReducer';
import type { KniffelState } from './types';

const withKniffel = (): KniffelState => {
  let s: KniffelState = kniffelReducer(INITIAL_KNIFFEL_STATE, {
    type: 'SET_PLAYERS',
    names: ['A', 'B'],
  });
  s = kniffelReducer(s, { type: 'ROLL_DICE', dice: [6, 6, 6, 6, 6] });
  s = kniffelReducer(s, { type: 'SCORE_CATEGORY', category: 'kniffel', score: 50 });
  s = kniffelReducer(s, { type: 'ROLL_DICE', dice: [1, 2, 3, 4, 6] });
  s = kniffelReducer(s, { type: 'SCORE_CATEGORY', category: 'chance', score: 16 });
  s = kniffelReducer(s, { type: 'ROLL_DICE', dice: [5, 5, 5, 5, 5] });
  return kniffelReducer(s, { type: 'SCORE_CATEGORY', category: 'kniffel_bonus', score: 1 });
};

describe('Kniffel bonus once per turn (audit 4)', () => {
  it('LW-1: switching the active player away and back does not allow a second bonus for the same roll', () => {
    let s = withKniffel();
    expect(s.players[0].scores.kniffel_bonus).toBe(1);
    s = kniffelReducer(s, { type: 'SWITCH_PLAYER', index: 1 });
    s = kniffelReducer(s, { type: 'SWITCH_PLAYER', index: 0 });
    expect(s.rollCount).toBe(1); // same roll still on the table
    s = kniffelReducer(s, { type: 'SCORE_CATEGORY', category: 'kniffel_bonus', score: 1 });
    expect(s.players[0].scores.kniffel_bonus).toBe(1);
  });

  it('LW-2: a game saved before `bonusTaken` existed (bonus just taken) does not pay it again', () => {
    const saved = withKniffel();
    const legacy: KniffelState = { ...saved };
    delete legacy.bonusTaken;
    legacy.moveHistory = legacy.moveHistory.map(({ previousBonusTaken: _, ...m }) => m);
    const s = kniffelReducer(legacy, {
      type: 'SCORE_CATEGORY',
      category: 'kniffel_bonus',
      score: 1,
    });
    expect(s.players[0].scores.kniffel_bonus).toBe(1);
  });
});
