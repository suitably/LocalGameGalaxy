import { describe, it, expect } from 'vitest';
import { kniffelReducer, INITIAL_KNIFFEL_STATE, createEmptyScores } from './kniffelReducer';
import { kniffelRoomReducer, INITIAL_KNIFFEL_ROOM } from './kniffelRoom';
import { evaluatePossibleScores } from './kniffelScoring';

const withKniffel = () => {
  const s = {
    ...INITIAL_KNIFFEL_STATE,
    players: INITIAL_KNIFFEL_STATE.players.map((p, i) => ({
      ...p,
      scores: { ...createEmptyScores(), kniffel: i === 0 ? 50 : null },
    })),
  };
  return kniffelReducer(s, { type: 'ROLL_DICE', dice: [4, 4, 4, 4, 4] });
};

describe('kniffel audit', () => {
  it('LA-K1: scoring the extra-Kniffel bonus keeps the rolled dice and roll count (turn continues)', () => {
    const rolled = withKniffel();
    const after = kniffelReducer(rolled, {
      type: 'SCORE_CATEGORY',
      category: 'kniffel_bonus',
      score: 50,
    });
    expect(after.dice).toEqual([4, 4, 4, 4, 4]);
    expect(after.rollCount).toBe(1);
  });

  it('LA-K2: room SCORE of kniffel_bonus does not wipe the dice needed to fill a box (joker)', () => {
    const base = {
      ...INITIAL_KNIFFEL_ROOM,
      hostId: 'a',
      rules: 'international' as const,
      players: [
        { id: 'a', name: 'A', scores: { ...createEmptyScores(), kniffel: 50 } },
        { id: 'b', name: 'B', scores: createEmptyScores() },
      ],
    };
    let s = kniffelRoomReducer(base, { type: 'ROLL', dice: [4, 4, 4, 4, 4] });
    s = kniffelRoomReducer(s, { type: 'SCORE', category: 'kniffel_bonus', score: 100 });
    // The player still has to enter a box with these dice: roll count must stay > 0.
    expect(s.rollCount).toBeGreaterThan(0);
  });

  it('LA-K3: room rejects a kniffel_bonus when the player has no scored Kniffel', () => {
    const base = {
      ...INITIAL_KNIFFEL_ROOM,
      hostId: 'a',
      players: [
        { id: 'a', name: 'A', scores: createEmptyScores() },
        { id: 'b', name: 'B', scores: createEmptyScores() },
      ],
    };
    let s = kniffelRoomReducer(base, { type: 'ROLL', dice: [1, 2, 3, 4, 6] });
    s = kniffelRoomReducer(s, { type: 'SCORE', category: 'kniffel_bonus', score: 50 });
    expect(s.players[0].scores.kniffel_bonus).toBeNull();
  });

  it('LA-K4: international bonus is 0 while the Kniffel box is still empty', () => {
    const r = evaluatePossibleScores([3, 3, 3, 3, 3], 'international', { kniffel: null });
    expect(r.kniffel_bonus).toBe(0);
  });
});
