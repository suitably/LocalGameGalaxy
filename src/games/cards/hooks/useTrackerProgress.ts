/**
 * State of a card tracker that survives a reload and leaving the page [ID: GAME-CARDS-PROGRESS]
 */
import { useEffect, useState } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { SavedCardGame } from '../logic/savedCardGame';

/**
 * Opens `session.progress` if it has the tracker's shape, else a fresh sheet, and saves every
 * change. "New game" removes the record (`CardsGame`).
 */
export function useTrackerProgress<T>(
  { gameId, players, progress: saved }: SavedCardGame,
  isProgress: (value: unknown) => value is T,
  fresh: () => T,
) {
  const [progress, setProgress] = useState<T>(() => (isProgress(saved) ? saved : fresh()));

  useEffect(() => {
    storage.setJson<SavedCardGame>(STORAGE_KEYS.CARDS_CURRENT_GAME, { gameId, players, progress });
  }, [gameId, players, progress]);

  return { progress, setProgress, restart: () => setProgress(fresh()) };
}
