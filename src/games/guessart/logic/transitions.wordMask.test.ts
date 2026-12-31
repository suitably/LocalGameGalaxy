import { describe, it, expect } from 'vitest';
import { applyWordSelection } from './transitions';
import type { GuessArtRound } from './types';

const baseRound = (over: Partial<GuessArtRound> = {}): GuessArtRound =>
  ({
    id: 'r',
    gameId: 'g',
    roundNumber: 1,
    drawnById: 'a',
    status: 'selecting',
    word: '',
    wordId: null,
    wordLanguageCode: 'en',
    wordDifficulty: 3,
    translations: {},
    guesses: [],
    hintLevel: 0,
    hintRequested: false,
    hintLetters: [],
    wordMask: [],
    wordLength: 0,
    canvasData: null,
    createdAt: '',
    updatedAt: '',
    completedAt: null,
    ...over,
  }) as GuessArtRound;

describe('transitions audit', () => {
  it('word mask length matches the trimmed word', () => {
    const r = applyWordSelection(
      { status: 'selecting', options: { language: 'en', manualWordMode: false } },
      baseRound(),
      { word: '  Dog  ' } as never,
      'en',
      [],
    );
    expect(r.word).toBe('Dog');
    expect(r.wordMask).toHaveLength(3);
    expect(r.wordLength).toBe(3);
  });
});
