import { createLogger } from '../../logger';
import type { RemotePeerBase, WebRTCHostManagerCallbacks } from '../hostManagerTypes';
import { findStalePeersByDevice } from '../peerRegistry';
import type { WireMessage } from '../trackerProtocol';
import { claimDevice, type DeviceProof } from './deviceSecrets';
import { parsePeerIdentity } from './parsePeerIdentity';

const log = createLogger('WebRTCHostManager');

/** What `applyPeerIdentity` needs of the `WebRTCHostManager`. */
export interface IdentityHost<T extends RemotePeerBase> {
  peers: Map<string, T>;
  partyId: string;
  callbacks?: WebRTCHostManagerCallbacks<T>;
}

/** Whether `peer` may have the device id it claims (`claimDevice`). */
function acceptsDevice<T extends RemotePeerBase>(
  { peers, partyId, callbacks }: IdentityHost<T>,
  peer: T,
  deviceId: string,
  proof: DeviceProof,
): boolean {
  if (deviceId === peer.deviceId) return true;
  // Phones without a device id are addressed, and get their role, by peer id
  const claim = peers.has(deviceId)
    ? 'refused'
    : claimDevice(partyId, deviceId, proof, peer.certificate);
  if (claim === 'refused') log.warn('Device id refused, peer stays a guest:', peer.peerId);
  if (claim === 'new') callbacks?.onNewDevice?.(deviceId);
  return claim !== 'refused';
}

/**
 * Applies an `identify` message (from the tracker or the data channel) to a peer: stores what
 * `parsePeerIdentity` accepts of name/hue/deviceId, replaces earlier peers of the same device
 * (destroyed and removed from `peers`) and notifies `onPeerUpdated`. Returns the ids of the
 * replaced peers. A device id that is turned down changes nothing: the phone stays connected, as
 * a guest under its peer id, and the phone the id belongs to keeps its place.
 *
 * The device id counts only over the data channel: whoever passed a phone's offer on holds the
 * tracker channel, and only the data channel shows that the phone has the certificate it names.
 */
export function applyPeerIdentity<T extends RemotePeerBase>(
  host: IdentityHost<T>,
  remotePeer: T,
  message: WireMessage,
  source: 'tracker' | 'WebRTC',
): string[] {
  const { peers, callbacks } = host;
  const identity = parsePeerIdentity(message);
  log.debug(`Received identity (${source}):`, identity.name, identity.hue);
  remotePeer.name = identity.name || remotePeer.name;
  remotePeer.hue = identity.hue;
  const deviceId = source === 'WebRTC' ? identity.deviceId : undefined;
  const isAccepted = deviceId && acceptsDevice(host, remotePeer, deviceId, identity);
  remotePeer.deviceId = isAccepted ? deviceId : remotePeer.deviceId;

  const stalePeerIds = findStalePeersByDevice(peers, remotePeer.peerId, remotePeer.deviceId);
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
