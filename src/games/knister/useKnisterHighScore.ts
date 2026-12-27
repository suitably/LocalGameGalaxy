/**
 * This device's Knister record [ID: HOOK-KNISTER-HIGH-SCORE]
 *
 * `finalScore` is the total of a finished game that counts here (the best sheet on one device, the
 * own sheet in a party room), `null` while playing. The reducers stay free of storage.
 */
import { useEffect } from 'react';
import { storage, STORAGE_KEYS } from '../../lib/storage';

const load = () => Number(storage.get(STORAGE_KEYS.KNISTER_HIGHSCORE, '0')) || 0;

export function useKnisterHighScore(finalScore: number | null): number {
  useEffect(() => {
    if (finalScore !== null && finalScore > load())
      storage.set(STORAGE_KEYS.KNISTER_HIGHSCORE, String(finalScore));
  }, [finalScore]);
  return Math.max(load(), finalScore ?? 0);
}
