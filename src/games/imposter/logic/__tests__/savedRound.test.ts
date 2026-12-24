import { describe, expect, it } from 'vitest';
import { isRunningRound, isSavedImposterRound } from '../savedRound';
import type { GameState } from '../types';

const round: GameState = {
  phase: 'HANDOVER',
  players: [
    { id: 'a', name: 'Ada', isImposter: true },
    { id: 'b', name: 'Ben', isImposter: false },
  ],
  selectedCategories: [],
  selectedWord: 'lamp',
  selectedHint: 'light',
  imposterCount: 1,
  timerLength: 60,
  remainingTime: 60,
  isPaused: false,
  currentPlayerIndex: 1,
  winner: null,
};

describe('saved Imposter round', () => {
  it('is kept until it ends', () => {
    for (const phase of ['HANDOVER', 'TIMER', 'VOTING'] as const) {
      expect(isRunningRound({ phase })).toBe(true);
      expect(isSavedImposterRound(JSON.parse(JSON.stringify({ ...round, phase })))).toBe(true);
    }
    for (const phase of ['LOBBY', 'RESULT'] as const) {
      expect(isRunningRound({ phase })).toBe(false);
      expect(isSavedImposterRound({ ...round, phase })).toBe(false);
    }
  });

  it.each([
    ['nothing', null],
    ['a player who does not exist', { ...round, currentPlayerIndex: 2 }],
    ['no word', { ...round, selectedWord: null }],
    ['a player without a role', { ...round, players: [{ id: 'a', name: 'Ada' }] }],
    ['no categories', { ...round, selectedCategories: undefined }],
    ['no clock', { ...round, remainingTime: undefined }],
  ])('is refused with %s', (_, saved) => {
    expect(isSavedImposterRound(saved)).toBe(false);
  });
});
