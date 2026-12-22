/**
 * wordleSubmit.ts - pure submit rule: state + dictionary check -> next state + what to record.
 */

import { wordleEngine } from './wordleEngine';
import { isDictionaryWord } from './dictionary';
import { getTodayDateKey } from './wordleStorage';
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

function previousDateKey(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return getTodayDateKey(new Date(year, month - 1, day - 1));
}

/**
 * Stats after recording a finished game. Only daily puzzles count, each date once and in
 * order; the streak continues only from the day before.
 */
export function applyWordleRecord(prevStats: WordleStats, record: WordleRecord): WordleStats {
  const last = prevStats.lastCompletedDate;
  if (record.mode !== 'daily' || (last && record.dateKey <= last)) return prevStats;
  const continues = last === previousDateKey(record.dateKey);
  return wordleEngine.updateStats(
    continues ? prevStats : { ...prevStats, currentStreak: 0 },
    record.won,
    record.guessCount,
    record.dateKey,
  );
}

/** The streak to show: 0 once the last completed daily is older than yesterday. */
export function displayedStreak(stats: WordleStats, todayKey: string): number {
  const last = stats.lastCompletedDate;
  return last && last >= previousDateKey(todayKey) ? stats.currentStreak : 0;
}
