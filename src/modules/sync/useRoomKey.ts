import { useCallback, useSyncExternalStore } from 'react';
import { getRoomKey, onRoomKeyChange } from './roomKeys';

/** The key of a room or game, followed while it changes, also in another tab [ID: HOOK-SYNC-ROOM-KEY] */
export function useRoomKey(scopeId: string | null | undefined): string | null {
  const subscribe = useCallback((listener: () => void) => {
    const end = onRoomKeyChange(listener);
    window.addEventListener('storage', listener);
    return () => {
      end();
      window.removeEventListener('storage', listener);
    };
  }, []);
  const read = () => getRoomKey(scopeId);
  return useSyncExternalStore(subscribe, read, read);
}
