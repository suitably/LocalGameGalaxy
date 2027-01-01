/**
 * Keeps the key of a Stammtisch that was saved without one [ID: HOOK-PARTY-KEEP-STAMMTISCH-KEY]
 *
 * Such a room is locked here until an invite brings the key (#2520), and would be again on the next
 * evening.
 */
import { useEffect } from 'react';
import { useRoomKey } from '../../../modules/sync/useRoomKey';
import {
  findStammtisch,
  loadStammtische,
  saveStammtische,
  upsertStammtisch,
} from '../logic/stammtisch';

export function useKeepStammtischKey(roomId: string): void {
  const roomKey = useRoomKey(roomId);
  useEffect(() => {
    const list = loadStammtische();
    const stored = findStammtisch(list, roomId);
    if (stored && !stored.roomKey && roomKey)
      saveStammtische(upsertStammtisch(list, { ...stored, roomKey }));
  }, [roomId, roomKey]);
}
