import type { DeviceProof } from './logic/deviceSecrets';

/**
 * Identity fields a phone sends in its `identify` message (tracker or data channel). The proof that
 * `deviceId` is this phone's is never stored on the peer.
 */
export interface PeerIdentity extends DeviceProof {
  name?: string;
  hue?: number;
  deviceId?: string;
}

/**
 * Peers that belong to the same device as `keepPeerId` and should be replaced by it
 * (a phone that reconnected gets a new peer id but keeps its persistent `deviceId`).
 */
export function findStalePeersByDevice(
  peers: Iterable<[string, { deviceId?: string }]>,
  keepPeerId: string,
  deviceId: string | undefined,
): string[] {
  if (!deviceId) return [];
  const stale: string[] = [];
  for (const [peerId, peer] of peers) {
    if (peerId !== keepPeerId && peer.deviceId === deviceId) stale.push(peerId);
  }
  return stale;
}

/** The peer that is reached over `connection`, e.g. the one negotiated over a tracker channel. */
export function findByConnection<T extends { peer: unknown }>(
  peers: Iterable<T>,
  connection: unknown,
): T | undefined {
  for (const peer of peers) if (peer.peer === connection) return peer;
  return undefined;
}
