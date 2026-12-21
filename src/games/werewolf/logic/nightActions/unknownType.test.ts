import { describe, expect, it } from 'vitest';
import { applyNightAction } from './index';
import { INITIAL_STATE, type GameState, type NightAction } from '../types';

describe('applyNightAction with an unknown type', () => {
  it('does not throw and only logs the decision, like the old reducer default path', () => {
    const state: GameState = {
      ...INITIAL_STATE,
      players: [
        { id: 'a', name: 'a', role: 'VILLAGER', isAlive: true, needsToAct: false, powerState: {} },
      ],
      phase: 'NIGHT',
    };
    const action = { type: 'SOMETHING_NEW' } as unknown as NightAction;
    const next = applyNightAction(state, action, 'SEER');
    expect(next.players).toEqual(state.players);
    expect(next.nightActionLog).toEqual(state.nightActionLog);
    expect(next.nightDecisions).toEqual([{ role: 'SEER', action }]);
  });
});
