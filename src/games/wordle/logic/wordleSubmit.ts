/**
 * wordleSubmit.ts - pure submit rule: state + dictionary check -> next state + what to record.
 */

import { wordleEngine } from './wordleEngine';
import { isDictionaryWord } from './dictionary';
import type { WordleState, WordleStats } from './types';

/** Result of a finished game that the caller records exactly once. */
export interface WordleRecord {
  won: boolean;
  guessCount: number;
  mode: WordleState['mode'];
  dateKey: string;
}

export interface SubmitResult {
  state: WordleState;
  record: WordleRecord | null;
}

export function submitWordleGuess(
  prev: WordleState,
  dictionaryOnly: boolean,
  language: string,
): SubmitResult {
  if (prev.status !== 'playing') return { state: prev, record: null };

  if (prev.currentInput.length !== 5) {
    return {
      state: { ...prev, invalidWordShake: true, message: 'wordle.not_enough_letters' },
      record: null,
    };
  }

  const guess = prev.currentInput.toUpperCase();

  // Unknown word: shake and hint, keep the typed letters, no attempt used.
  if (dictionaryOnly && !isDictionaryWord(guess, language, prev.targetWord)) {
    return {
      state: { ...prev, invalidWordShake: true, message: 'wordle.not_in_dictionary' },
      record: null,
    };
  }

  const evaluation = wordleEngine.evaluateGuess(guess, prev.targetWord);
  const newGuesses = [...prev.guesses, guess];
  const newEvaluations = [...prev.evaluations, evaluation];

  const won = guess === prev.targetWord;
  const lost = !won && newGuesses.length >= 6;
  const status = won ? 'won' : lost ? 'lost' : 'playing';

  return {
    state: {
      ...prev,
      guesses: newGuesses,
      evaluations: newEvaluations,
      currentInput: '',
      status,
      invalidWordShake: false,
      message: won ? 'wordle.congratulations' : lost ? 'wordle.game_over' : null,
    },
    record:
      status === 'playing'
        ? null
        : { won, guessCount: newGuesses.length, mode: prev.mode, dateKey: prev.dateKey },
  };
}

/** Stats after recording a finished game; a daily date already recorded is not counted again. */
export function applyWordleRecord(prevStats: WordleStats, record: WordleRecord): WordleStats {
  if (record.mode === 'daily' && prevStats.lastCompletedDate === record.dateKey) return prevStats;
  return wordleEngine.updateStats(
    prevStats,
    record.won,
    record.guessCount,
    record.mode === 'daily' ? record.dateKey : undefined,
  );
}
