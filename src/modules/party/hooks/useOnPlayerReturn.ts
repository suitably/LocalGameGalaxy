import { useEffect, useLayoutEffect, useRef } from 'react';
import { universalPartyManager } from '../logic/universalPartyManager';
import { createReturnWatch } from '../logic/playerReturns';

/** Calls `onReturn` when a player of the room is heard again (and once when the page opens). */
export function useOnPlayerReturn(roomId: string, onReturn: () => void): void {
  const call = useRef(onReturn);
  useLayoutEffect(() => {
    call.current = onReturn;
  });
  useEffect(() => {
    const returned = createReturnWatch();
    return universalPartyManager.onPartyUpdate((state) => {
      if (state.roomId !== roomId) return;
      const present = state.players.filter((p) => universalPartyManager.isPresent(p.id));
      if (returned(present.map((p) => p.id))) call.current();
    });
  }, [roomId]);
}
