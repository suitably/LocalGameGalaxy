import { expect, it } from 'vitest';
import { INITIAL_KNIFFEL_STATE, kniffelReducer } from '../kniffelReducer';

it('a new name keeps scores, turn and dice (#1288)', () => {
  let state = kniffelReducer(INITIAL_KNIFFEL_STATE, {
    type: 'SCORE_CATEGORY',
    category: 'chance',
    score: 23,
  });
  state = kniffelReducer(state, { type: 'ROLL_DICE', dice: [6, 6, 6, 2, 1] });
  const renamed = kniffelReducer(state, { type: 'RENAME_PLAYERS', names: ['Anna', 'Ben'] });
  expect(renamed.players.map((p) => p.name)).toEqual(['Anna', 'Ben']);
  expect({ ...renamed, players: null }).toEqual({ ...state, players: null });
  expect(renamed.players.map((p) => [p.id, p.scores])).toEqual(
    state.players.map((p) => [p.id, p.scores]),
  );
  // Another number of names is not a rename.
  expect(kniffelReducer(state, { type: 'RENAME_PLAYERS', names: ['Anna'] })).toBe(state);
});
