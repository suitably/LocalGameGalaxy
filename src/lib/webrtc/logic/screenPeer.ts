/**
 * Read-only screen clients [ID: LOGIC-WEBRTC-SCREEN-PEER]
 *
 * A TV that joins a party over the network to show it (Melodiq `/games/melodiq/tv?role=screen`)
 * connects like a phone but never plays. It marks itself with this device-id prefix in its
 * `identify`, so the host keeps it out of the player list (`peers`, `activePeers`, the roster)
 * and lists it under `screenPeers` instead.
 */

const SCREEN_DEVICE_PREFIX = 'screen-';

/** The device id a screen client announces (`id` once prefixed). */
export function screenDeviceId(id: string): string {
  return id.startsWith(SCREEN_DEVICE_PREFIX) ? id : `${SCREEN_DEVICE_PREFIX}${id}`;
}

/** True for a peer that announced itself as a screen. */
export function isScreenPeer(peer: { deviceId?: string }): boolean {
  return typeof peer.deviceId === 'string' && peer.deviceId.startsWith(SCREEN_DEVICE_PREFIX);
}

/** Splits connected peers into players (phones) and screens, keeping their order. */
export function splitScreenPeers<T extends { deviceId?: string }>(
  peers: readonly T[],
): { players: T[]; screens: T[] } {
  const players: T[] = [];
  const screens: T[] = [];
  for (const peer of peers) (isScreenPeer(peer) ? screens : players).push(peer);
  return { players, screens };
}
