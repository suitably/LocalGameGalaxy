/**
 * The note that the host was lost with the running game [ID: HOOK-PARTY-LOST-HOST] (ADR-0015)
 */
import { useEffect, useState } from 'react';
import { lostHostNotice } from '../logic/hostHandover';
import { universalPartyManager, type PartyRoomState } from '../logic/universalPartyManager';

export function useLostHostNotice(roomId: string | null, gameHostId?: string) {
  const [state, setState] = useState<PartyRoomState | null>(() =>
    universalPartyManager.getRoomState(),
  );
  useEffect(() => universalPartyManager.onPartyUpdate(setState), []);
  return state && state.roomId === roomId ? lostHostNotice(state, gameHostId) : null;
}
