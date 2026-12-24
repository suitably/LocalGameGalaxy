/**
 * wordleStorage.ts - Persistence Layer for Wordle Daily Challenges & Stats [ID: WORDLE-STORAGE]
 * Uses centralized storage service with in-memory fallback.
 */

import { wordleEngine } from './wordleEngine';
import type { WordleState, WordleStats } from './types';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getDailyStorageKey, normalizeWordleLang } from './dailyKey';

const STATS_STORAGE_KEY = STORAGE_KEYS.WORDLE_STATS;

export function loadDailyGameState(lang: string, dateKey: string): WordleState {
  const langKey = normalizeWordleLang(lang);
  const target = wordleEngine.getDailyTargetWord(langKey, dateKey);
  const storageKey = getDailyStorageKey(langKey, dateKey);

  const parsed = storage.getJson<any>(storageKey, null);
  if (parsed) {
    const status = parsed.status === 'won' || parsed.status === 'lost' ? parsed.status : 'playing';
    const guesses = Array.isArray(parsed.guesses) ? parsed.guesses : [];
    const evaluations = Array.isArray(parsed.evaluations) ? parsed.evaluations : [];

    return {
      targetWord: target,
      guesses,
      evaluations,
      currentInput: '',
      status,
      mode: 'daily',
      dateKey,
      invalidWordShake: false,
      message:
        status === 'won' ? 'wordle.congratulations' : status === 'lost' ? 'wordle.game_over' : null,
    };
  }

  return {
    targetWord: target,
    guesses: [],
    evaluations: [],
    currentInput: '',
    status: 'playing',
    mode: 'daily',
    dateKey,
    invalidWordShake: false,
    message: null,
  };
}

export function saveDailyGameState(
  lang: string,
  dateKey: string,
  state: Pick<WordleState, 'guesses' | 'evaluations' | 'status'>,
): void {
  // Only persist if at least one guess was made or the game has concluded
  if (state.guesses.length === 0 && state.status === 'playing') {
    return;
  }

  const storageKey = getDailyStorageKey(lang, dateKey);
  storage.setJson(storageKey, {
    guesses: state.guesses,
    evaluations: state.evaluations,
    status: state.status,
  });
}

export function loadWordleStats(): WordleStats {
  return storage.getJson<WordleStats>(STATS_STORAGE_KEY, wordleEngine.getInitialStats());
}

export function saveWordleStats(stats: WordleStats): void {
  storage.setJson(STATS_STORAGE_KEY, stats);
}

export function loadDictionaryOnly(): boolean {
  return storage.getJson<boolean>(STORAGE_KEYS.WORDLE_DICTIONARY_ONLY, true) !== false;
}

export function saveDictionaryOnly(value: boolean): void {
  storage.setJson(STORAGE_KEYS.WORDLE_DICTIONARY_ONLY, value);
}
