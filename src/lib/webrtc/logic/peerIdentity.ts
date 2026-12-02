import { createLogger } from '../../logger';
import type { RemotePeerBase, WebRTCHostManagerCallbacks } from '../hostManagerTypes';
import { findStalePeersByDevice, type PeerIdentity } from '../peerRegistry';

const log = createLogger('WebRTCHostManager');

/**
 * Applies an `identify` message (from the tracker or the data channel) to a peer: stores
 * name/hue/deviceId, replaces earlier peers of the same device (destroyed and removed from
 * `peers`) and notifies `onPeerUpdated`. Returns the ids of the replaced peers.
 */
export function applyPeerIdentity<T extends RemotePeerBase>(
  peers: Map<string, T>,
  remotePeer: T,
  identity: PeerIdentity,
  source: 'tracker' | 'WebRTC',
  callbacks?: WebRTCHostManagerCallbacks<T>,
): string[] {
  log.debug(`Received identity (${source}):`, identity.name, identity.hue);
  remotePeer.name = identity.name || remotePeer.name;
  remotePeer.hue = identity.hue;
  remotePeer.deviceId = identity.deviceId;

  const stalePeerIds = findStalePeersByDevice(peers, remotePeer.peerId, identity.deviceId);
  for (const stalePeerId of stalePeerIds) {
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
  return stalePeerIds;
}
