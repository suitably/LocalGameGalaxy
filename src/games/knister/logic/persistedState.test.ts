import { describe, it, expect } from 'vitest';
import { isSavedKnisterState } from './persistedState';
import { INITIAL_KNISTER_STATE } from './knisterReducer';
import { knisterLocalReducer } from './knisterLocal';

describe('isSavedKnisterState', () => {
  it('accepts a real saved game', () => {
    const state = knisterLocalReducer(INITIAL_KNISTER_STATE, { type: 'SET_PLAYERS', names: ['A'] });
    expect(isSavedKnisterState(JSON.parse(JSON.stringify(state)))).toBe(true);
  });
  it('rejects null, arrays and wrong types', () => {
    for (const v of [null, [], 'x', 3, {}, { players: [] }, { players: {} }]) {
      expect(isSavedKnisterState(v)).toBe(false);
    }
  });
});
