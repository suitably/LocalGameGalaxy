/**
 * Host: phones over the party room's star [ID: HOOK-MELODIQ-STAR-PHONES] (ADR-0014)
 *
 * In a party room the host is already connected to its guests. `WebRTCMicManager` serves them
 * over that connection as phones like any other, next to those that come over the tracker.
 */
import { useEffect } from 'react';
import { universalPartyManager } from '../../../modules/party';
import { followStarHostLines } from '../../../modules/room-game';
import { useWebRTC } from '../audio/webRTCContextCore';
import { useHostRoom } from './useHostRoom';
import { MELODIQ_GAME_KEY } from './useMelodiqRoomTransport';

export function useStarPhones(): void {
  const { manager } = useWebRTC();
  // Only once the room is open: before, Melodiq asks no party service for anything (Q26)
  const room = useHostRoom();
  useEffect(() => {
    if (!manager || !room) return;
    // After a reload of this page nothing else takes the room's connections up again.
    universalPartyManager.resumePresence(room);
    universalPartyManager.subscribeToParty(room);
    return followStarHostLines(room, MELODIQ_GAME_KEY, (lines) => manager.serveLink(lines));
  }, [manager, room]);
}
