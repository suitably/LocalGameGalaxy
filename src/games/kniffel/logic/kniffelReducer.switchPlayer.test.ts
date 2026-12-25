import { describe, expect, it } from 'vitest';
import { INITIAL_KNIFFEL_STATE, kniffelReducer } from './kniffelReducer';
import type { KniffelAction } from './types';

const play = (...actions: KniffelAction[]) => actions.reduce(kniffelReducer, INITIAL_KNIFFEL_STATE);

const ROLLED: KniffelAction[] = [
  { type: 'ROLL_DICE', dice: [6, 6, 6, 6, 1] },
  { type: 'TOGGLE_HOLD_DIE', index: 0 },
  { type: 'ROLL_DICE', dice: [6, 6, 6, 6, 6] },
];

describe('Kniffel: giving the turn to another player (#1675)', () => {
  it('starts their own turn instead of handing over the roll', () => {
    expect(play(...ROLLED, { type: 'SWITCH_PLAYER', index: 1 })).toMatchObject({
      activePlayerIndex: 1,
      dice: [1, 2, 3, 4, 5],
      heldDice: [false, false, false, false, false],
      rollCount: 0,
      bonusTaken: false,
    });
  });

  it('keeps the roll when the same or no existing player is chosen', () => {
    const rolled = play(...ROLLED);
    for (const index of [0, -1, 2, 0.5])
      expect(kniffelReducer(rolled, { type: 'SWITCH_PLAYER', index })).toBe(rolled);
  });
});
