import type { DirectJoin } from '../../lib/webrtc/logic/directJoin';
import { universalPartyManager, usePartyDirectHost } from '../../modules/party';
import { isPartyRoomCode } from '../../modules/party/logic/partyRoom';

/**
 * Join data of the host's room listener for an invite link shown inside a game, or null when
 * `partyId` is no lobby room of this device or the device has no listener.
 */
export function useLobbyDirectJoin(partyId: string): DirectJoin | null {
  const isLobby = isPartyRoomCode(partyId);
  const isHost = isLobby && universalPartyManager.isHost(partyId);
  return usePartyDirectHost(partyId, isHost, isLobby).join;
}
