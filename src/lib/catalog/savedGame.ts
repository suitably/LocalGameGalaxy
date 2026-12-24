/**
 * Builds a catalogue entry's `hasSavedGame` from the game's storage key [ID: LIB-CATALOG-SAVED-GAME]
 */
import { storage } from '../storage';

/**
 * `running` tells whether the stored record is a game somebody started and has not finished.
 * It gets whatever is stored: a record it cannot read is no game to go on with, never an error.
 */
export const savedGame =
  <T>(key: string, running: (saved: T) => boolean) =>
  (): boolean => {
    const saved = storage.getJson<T | null>(key, null);
    if (saved === null) return false;
    try {
      return running(saved);
    } catch {
      return false;
    }
  };
