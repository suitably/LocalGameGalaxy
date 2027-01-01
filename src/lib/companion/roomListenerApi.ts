/**
 * This device's room listener [ID: LIB-COMPANION-ROOM-LISTENER] (ADR-0014 path A): the one of
 * the paired companion server (`server/src/core/roomListener.ts`) or the Android app's own
 * (`nativeRoomListener.ts`).
 *
 * Only a server on this device counts: the host page reaches the listener over a loopback
 * socket, and the guests need this device's addresses.
 */
import { companionRequest } from './companionHttp';
import { companionConnection } from './companionSettings';
import { fetchNativeRoomListener } from './nativeRoomListener';
import { parseListenerJoin, type RoomListenerAccess } from './roomListenerJoin';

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
  const join = parseListenerJoin(body);
  if (!join) return null;
  const { controlUrl } = body as Record<string, unknown>;
  if (typeof controlUrl !== 'string' || !CONTROL_URL.test(controlUrl)) return null;
  return { join, controlUrl };
}

async function fetchServerRoomListener(): Promise<RoomListenerAccess | null> {
  const connection = companionConnection();
  if (!connection || !isLoopbackUrl(connection.url)) return null;
  try {
    return parseRoomListener(await companionRequest<unknown>('/api/room-listener'));
  } catch {
    return null;
  }
}

/** Asks the paired server on this device, then the app itself; null if neither has a listener. */
export const fetchRoomListener = async (): Promise<RoomListenerAccess | null> =>
  (await fetchServerRoomListener()) ?? (await fetchNativeRoomListener());
