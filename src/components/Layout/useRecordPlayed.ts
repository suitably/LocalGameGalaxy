/**
 * Remembers which game was opened, for the hub's "Played recently" [ID: HOOK-RECORD-PLAYED]
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { playedEntryId, recordPlayed } from '../../lib/recentGames';

export function useRecordPlayed(): void {
  const { pathname, search } = useLocation();
  useEffect(() => {
    const id = playedEntryId(pathname, search);
    if (id) recordPlayed(id);
  }, [pathname, search]);
}
