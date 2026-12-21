import { describe, it, expect } from 'vitest';
import { isSavedKniffelState } from '../persistedState';
import { INITIAL_KNIFFEL_STATE, kniffelReducer } from '../kniffelReducer';

describe('isSavedKniffelState', () => {
  it('accepts a real saved game', () => {
    const state = kniffelReducer(INITIAL_KNIFFEL_STATE, { type: 'SET_PLAYERS', names: ['A', 'B'] });
    expect(isSavedKniffelState(JSON.parse(JSON.stringify(state)))).toBe(true);
  });
  it('rejects null, arrays and wrong types', () => {
    for (const v of [null, undefined, [], 'x', 3, {}, { players: [] }, { players: 'a' }]) {
      expect(isSavedKniffelState(v)).toBe(false);
    }
  });
});
