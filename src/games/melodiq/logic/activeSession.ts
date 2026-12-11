/**
 * The stored default singers of this device [ID: LOGIC-MELODIQ-ACTIVE-SESSION]
 *
 * `useProfiles` keeps a snapshot of the first profile(s) of the device (without later added ones,
 * without deleted ones); it seeds the singers of new queue entries and of the playing song.
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { ActivePlayer } from '../types';

export function readActiveSession(): ActivePlayer[] {
  const stored = storage.getJson<ActivePlayer[] | null>(STORAGE_KEYS.ACTIVE_SESSION, null);
  return Array.isArray(stored) ? stored : [];
}

export function writeActiveSession(players: ActivePlayer[]): void {
  storage.setJson(STORAGE_KEYS.ACTIVE_SESSION, players);
}
