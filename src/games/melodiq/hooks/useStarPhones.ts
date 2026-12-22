/**
 * Host: phones over the party room's star [ID: HOOK-MELODIQ-STAR-PHONES] (ADR-0014)
 *
 * In a party room the host is already connected to its guests. `WebRTCMicManager` serves them
 * over that connection as phones like any other, next to those that come over the tracker.
 */
import { useEffect } from 'react';
import { universalPartyManager } from '../../../modules/party';
import { isPartyRoomCode } from '../../../modules/party/logic/partyRoom';
import { followStarHostLines } from '../../../modules/room-game';
import { useWebRTC } from '../audio/webRTCContextCore';
import { MELODIQ_GAME_KEY } from './useMelodiqRoomTransport';

export function useStarPhones(): void {
  const { manager, partyId } = useWebRTC();
  useEffect(() => {
    if (!manager || !isPartyRoomCode(partyId)) return;
    // After a reload of this page nothing else takes the room's connections up again.
    universalPartyManager.resumePresence(partyId);
    universalPartyManager.subscribeToParty(partyId);
    return followStarHostLines(partyId, MELODIQ_GAME_KEY, (lines) => manager.serveLink(lines));
  }, [manager, partyId]);
}
