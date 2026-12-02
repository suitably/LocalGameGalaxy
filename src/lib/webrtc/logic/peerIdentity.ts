import { createLogger } from '../../logger';
import type { RemotePeerBase, WebRTCHostManagerCallbacks } from '../hostManagerTypes';
import { findStalePeersByDevice, type PeerIdentity } from '../peerRegistry';

const log = createLogger('WebRTCHostManager');

/**
 * Applies an `identify` message (from the tracker or the data channel) to a peer: stores
 * name/hue/deviceId, replaces earlier peers of the same device (destroyed and removed from
 * `peers`) and notifies `onPeerUpdated`.
 */
export function applyPeerIdentity<T extends RemotePeerBase>(
  peers: Map<string, T>,
  remotePeer: T,
  identity: PeerIdentity,
  source: 'tracker' | 'WebRTC',
  callbacks?: WebRTCHostManagerCallbacks<T>,
): void {
  log.debug(`Received identity (${source}):`, identity.name, identity.hue);
  remotePeer.name = identity.name || remotePeer.name;
  remotePeer.hue = identity.hue;
  remotePeer.deviceId = identity.deviceId;

  for (const stalePeerId of findStalePeersByDevice(peers, remotePeer.peerId, identity.deviceId)) {
    const stalePeer = peers.get(stalePeerId);
    if (!stalePeer) continue;
    log.debug(`Replacing stale peer ${stalePeerId} with ${remotePeer.peerId}`);
    stalePeer.peer.destroy();
    peers.delete(stalePeerId);
    callbacks?.onPeerRemoved?.(stalePeerId, stalePeer);
  }

  callbacks?.onPeerUpdated?.(
    remotePeer.peerId,
    remotePeer.name,
    remotePeer.hue,
    remotePeer.connectionId,
    remotePeer.deviceId,
  );
}
