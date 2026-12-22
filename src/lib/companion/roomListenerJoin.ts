/** What both sources of a room listener answer about it [ID: LIB-COMPANION-ROOM-LISTENER-JOIN] */
import type { SocketLike } from '../webrtc/directLink/listenerHostLink';
import { formatDirectJoin, type DirectJoin } from '../webrtc/logic/directJoin';

export interface RoomListenerAccess {
  /** What a guest needs: goes into the invite link. */
  join: DirectJoin;
  /** The listener's socket for the host page; holds the host token (server only). */
  controlUrl: string;
  /** Opens the connection to the listener where it is not a WebSocket (Android app). */
  createSocket?: (url: string) => SocketLike;
}

/** The join data in `{ available, udpPort, certHash, addresses }`; null if no guest can use it. */
export function parseListenerJoin(body: unknown): DirectJoin | null {
  if (typeof body !== 'object' || body === null) return null;
  const { available, udpPort, certHash, addresses } = body as Record<string, unknown>;
  if (available !== true || typeof udpPort !== 'number' || typeof certHash !== 'string')
    return null;
  if (!Array.isArray(addresses)) return null;
  const join: DirectJoin = {
    addresses: addresses.filter((entry): entry is string => typeof entry === 'string'),
    port: udpPort,
    certHash,
  };
  // An offline device has no address a guest could reach.
  return formatDirectJoin(join) === null ? null : join;
}
