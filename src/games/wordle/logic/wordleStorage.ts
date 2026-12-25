/**
 * wordleStorage.ts - Persistence Layer for Wordle Daily Challenges & Stats [ID: WORDLE-STORAGE]
 * Uses centralized storage service with in-memory fallback.
 */

import { wordleEngine } from './wordleEngine';
import type { WordleState, WordleStats } from './types';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getDailyStorageKey, normalizeWordleLang } from './dailyKey';
import { legacyDailyWord } from './dailyWord';

const STATS_STORAGE_KEY = STORAGE_KEYS.WORDLE_STATS;

/**
 * The word a saved daily puzzle was played with. Entries from before the word was saved used the
 * old selection; a won one shows its word as the last guess.
 */
export function savedDailyWord(
  saved: { targetWord?: unknown; status?: unknown; guesses?: unknown },
  lang: string,
  dateKey: string,
): string {
  if (typeof saved.targetWord === 'string' && saved.targetWord) return saved.targetWord;
  const last = Array.isArray(saved.guesses) ? saved.guesses[saved.guesses.length - 1] : undefined;
  if (saved.status === 'won' && typeof last === 'string') return last;
  return legacyDailyWord(wordleEngine.getTargetWordList(lang), dateKey);
}

export function loadDailyGameState(lang: string, dateKey: string): WordleState {
  const langKey = normalizeWordleLang(lang);
  const storageKey = getDailyStorageKey(langKey, dateKey);

  const parsed = storage.getJson<any>(storageKey, null);
  if (parsed) {
    const status = parsed.status === 'won' || parsed.status === 'lost' ? parsed.status : 'playing';
    const guesses = Array.isArray(parsed.guesses) ? parsed.guesses : [];
    const evaluations = Array.isArray(parsed.evaluations) ? parsed.evaluations : [];

    return {
      targetWord: savedDailyWord(parsed, langKey, dateKey),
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
    targetWord: wordleEngine.getDailyTargetWord(langKey, dateKey),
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
  state: Pick<WordleState, 'targetWord' | 'guesses' | 'evaluations' | 'status'>,
): void {
  // Only persist if at least one guess was made or the game has concluded
  if (state.guesses.length === 0 && state.status === 'playing') {
    return;
  }

  const storageKey = getDailyStorageKey(lang, dateKey);
  storage.setJson(storageKey, {
    targetWord: state.targetWord,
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
