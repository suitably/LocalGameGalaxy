/**
 * Most songs on the timeline of a game together, per selection of playlists, kept on this device
 * [ID: GAME-TUNETRACE-TOGETHER-BEST]
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';

/** Deck id → number of songs; `mixDecks` names the id of several playlists. */
type Bests = Record<string, number>;

const isBests = (value: unknown): value is Bests =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((count) => typeof count === 'number');

const load = (): Bests => storage.getValidated(STORAGE_KEYS.TUNETRACE_TOGETHER_BEST, isBests, {});

/** 0 before the first finished game. */
export const bestTogether = (deckId: string): number =>
  new Map(Object.entries(load())).get(deckId) ?? 0;

export function keepBestTogether(deckId: string, songs: number): void {
  if (songs > bestTogether(deckId))
    storage.setJson(STORAGE_KEYS.TUNETRACE_TOGETHER_BEST, { ...load(), [deckId]: songs });
}
