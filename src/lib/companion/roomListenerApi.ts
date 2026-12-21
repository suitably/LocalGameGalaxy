/**
 * The room listener of the paired companion server [ID: LIB-COMPANION-ROOM-LISTENER]
 * (ADR-0014 path A; server side: `server/src/core/roomListener.ts`).
 *
 * Only a server on this device counts: the host page reaches the listener over a loopback
 * socket, and the guests need this device's addresses.
 */
import { formatDirectJoin, type DirectJoin } from '../webrtc/logic/directJoin';
import { companionRequest } from './companionHttp';
import { getHelperUrl, isHelperActive } from './companionSettings';

export interface RoomListenerAccess {
  /** What a guest needs: goes into the invite link. */
  join: DirectJoin;
  /** The listener's socket for the host page; holds the host token. */
  controlUrl: string;
}

const CONTROL_URL = /^ws:\/\/127\.0\.0\.1:\d{1,5}\/host\?token=[A-Za-z0-9_-]{16,128}$/;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True if the server at `helperUrl` runs on this device. */
export function isLoopbackUrl(helperUrl: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(helperUrl).hostname);
  } catch {
    return false;
  }
}

/** Reads the answer of `GET /api/room-listener`; null if no listener can be used. */
export function parseRoomListener(body: unknown): RoomListenerAccess | null {
  if (typeof body !== 'object' || body === null) return null;
  const { available, udpPort, certHash, addresses, controlUrl } = body as Record<string, unknown>;
  if (available !== true || typeof udpPort !== 'number' || typeof certHash !== 'string')
    return null;
  if (!Array.isArray(addresses) || typeof controlUrl !== 'string') return null;
  if (!CONTROL_URL.test(controlUrl)) return null;
  const join: DirectJoin = {
    addresses: addresses.filter((entry): entry is string => typeof entry === 'string'),
    port: udpPort,
    certHash,
  };
  // An offline device has no address a guest could reach.
  return formatDirectJoin(join) === null ? null : { join, controlUrl };
}

/** Asks the paired server on this device for its room listener; null if there is none. */
export async function fetchRoomListener(): Promise<RoomListenerAccess | null> {
  if (!isHelperActive() || !isLoopbackUrl(getHelperUrl())) return null;
  try {
    return parseRoomListener(await companionRequest<unknown>('/api/room-listener'));
  } catch {
    return null;
  }
}
