import { describe, expect, it } from 'vitest';
import { createEmptyScores } from './kniffelReducer';
import {
  INITIAL_KNIFFEL_ROOM,
  kniffelRoomReducer,
  type KniffelRoomAction,
  type KniffelRoomState,
} from './kniffelRoom';

const base = (kniffel: number | null = 50): KniffelRoomState => ({
  ...INITIAL_KNIFFEL_ROOM,
  hostId: 'a',
  players: [
    { id: 'a', name: 'A', scores: { ...createEmptyScores(), kniffel } },
    { id: 'b', name: 'B', scores: createEmptyScores() },
  ],
});
const run = (s: KniffelRoomState, ...actions: KniffelRoomAction[]) =>
  actions.reduce(kniffelRoomReducer, s);

describe('kniffel room audit 2', () => {
  it('LR-2: the extra-Kniffel bonus is paid once per roll, not once per message', () => {
    const s = run(
      base(),
      { type: 'ROLL', dice: [4, 4, 4, 4, 4] },
      { type: 'SCORE', category: 'kniffel_bonus', score: 50 },
      { type: 'SCORE', category: 'kniffel_bonus', score: 50 },
      { type: 'SCORE', category: 'kniffel_bonus', score: 50 },
    );
    expect(s.players[0].scores.kniffel_bonus).toBe(1);
  });

  it('LR-3: HOLD with an index outside 0..4 leaves the held dice at five entries', () => {
    const s = run(base(null), { type: 'ROLL', dice: [1, 2, 3, 4, 6] }, { type: 'HOLD', index: 9 });
    expect(s.heldDice).toHaveLength(5);
    const t = run(base(null), { type: 'ROLL', dice: [1, 2, 3, 4, 6] }, { type: 'HOLD', index: -1 });
    expect(t.heldDice).toHaveLength(5);
  });

  it('LR-4: SCORE cannot write more than the rolled dice give for that box', () => {
    const s = run(
      base(null),
      { type: 'ROLL', dice: [1, 2, 3, 4, 6] },
      { type: 'SCORE', category: 'ones', score: 5 },
    );
    expect(s.players[0].scores.ones).not.toBe(5);
  });
});
