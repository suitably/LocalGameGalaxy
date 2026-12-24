import { buildDeviceConnectionUrl } from '../../../components/connection/connectionUrl';
import { useLobbyDirectJoin } from '../../../components/connection/useLobbyDirectJoin';
import { getHelperUrl, isHelperActive } from '../../../lib/companion/companionSettings';
import { inviteOrigin } from '../../../lib/inviteOrigin';
import { withDirectJoin } from '../../../lib/webrtc/logic/directJoin';
import { canInviteToRoom } from '../../../modules/party/logic/partyRoom';
import { useWebRTC } from '../audio/webRTCContextCore';
import { useHostRoom } from './useHostRoom';

/** The links the Melodiq host hands out, both with the same code (#1268). */
export function useMelodiqInvite() {
  const { partyId, activeTrackerUrls } = useWebRTC();
  const room = useHostRoom();
  // Not memoized: opening the room gives it a key without changing its code
  const link = (lobby: boolean) =>
    buildDeviceConnectionUrl({
      baseUrl: inviteOrigin(),
      clientPath: '/games/melodiq?role=client',
      partyId,
      trackerUrls: activeTrackerUrls,
      lobby,
      relayUrl: isHelperActive() ? getHelperUrl() : null,
    });
  return {
    room,
    /** Into the party room, or `null` while there is no open room to join. */
    roomUrl: room && canInviteToRoom(room) ? link(true) : null,
    /** Only into Melodiq, found through a tracker; needs no party services (Q26). */
    directUrl: link(false),
  };
}

/**
 * The same links for a QR code Melodiq draws itself: `roomUrl` also carries the join data of this
 * device's room listener. The listener is asked for only while `active`.
 */
export function useMelodiqQrInvite(active = true) {
  const { partyId } = useWebRTC();
  const { roomUrl, directUrl } = useMelodiqInvite();
  const join = useLobbyDirectJoin(active && roomUrl ? partyId : '');
  return { roomUrl: roomUrl && join ? withDirectJoin(roomUrl, join) : roomUrl, directUrl };
}
