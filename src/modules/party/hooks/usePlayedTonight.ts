import { useCallback, useSyncExternalStore } from 'react';
import { followedItems, followPlayedRoom } from '../logic/playedTonightRoom';
import type { PlayedItem } from '../logic/playedTonight';

/** Follows the "played tonight" list of a party room. */
export function usePlayedTonight(roomId: string): PlayedItem[] {
  const subscribe = useCallback(
    (listener: () => void) => followPlayedRoom(roomId).subscribe(listener),
    [roomId],
  );
  return useSyncExternalStore(subscribe, () => followedItems(roomId));
}
