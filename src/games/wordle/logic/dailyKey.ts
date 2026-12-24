/**
 * Storage key of a daily word [ID: WORDLE-DAILY-KEY]
 *
 * Apart from `wordleStorage.ts` so the catalogue can look for a started word without the word lists.
 */
import { storage } from '../../../lib/storage';

export const DAILY_STORAGE_PREFIX = 'galaxy_wordle_daily_';

export function getTodayDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeWordleLang(lang: string): 'de' | 'en' {
  return lang.startsWith('de') ? 'de' : 'en';
}

export function getDailyStorageKey(lang: string, dateKey: string): string {
  const langKey = normalizeWordleLang(lang);
  return `${DAILY_STORAGE_PREFIX}${langKey}_${dateKey}`;
}

/** Today's word in the language of the app has guesses and is not solved or lost yet. */
export function hasStartedDaily(lang: string, now = new Date()): boolean {
  const saved = storage.getJson<{ status?: string; guesses?: unknown } | null>(
    getDailyStorageKey(lang, getTodayDateKey(now)),
    null,
  );
  return Array.isArray(saved?.guesses) && saved.guesses.length > 0 && saved.status === 'playing';
}
