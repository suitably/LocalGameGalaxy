/**
 * Whether the party names this device or another one as host of a room [ID: HOOK-PARTY-HOST-SEAT]
 *
 * For pages whose host and guest sides differ and that stay open across a host change (#1241).
 * `null` while the party says nothing (not a party room, or no state yet).
 */
import { useEffect, useState } from 'react';
import { universalPartyManager, type PartyRoomState } from '../logic/universalPartyManager';

export type HostSeat = 'self' | 'other' | null;

function seatIn(state: PartyRoomState | null, roomId: string | null): HostSeat {
  if (!roomId || state?.roomId !== roomId || !state.hostId) return null;
  return state.hostId === universalPartyManager.getMyPlayerId() ? 'self' : 'other';
}

export function useHostSeat(roomId: string | null): HostSeat {
  const [, setSeat] = useState<HostSeat>(null);
  useEffect(() => {
    if (!roomId) return;
    // Only takes the room up again if this device is in it (e.g. after a reload of the page).
    universalPartyManager.resumePresence(roomId);
    return universalPartyManager.onPartyUpdate((state) => {
      if (state.roomId === roomId) setSeat(seatIn(state, roomId));
    });
  }, [roomId]);
  return seatIn(universalPartyManager.getRoomState(), roomId);
}
