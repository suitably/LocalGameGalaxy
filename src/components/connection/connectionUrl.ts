/**
 * Builds the full client connection URL for a phone to scan and join via WebRTC.
 * Swaps localhost/127.0.0.1 tracker IPs with the actual reachable host domain/IP if available.
 */
import { withDirectJoin, type DirectJoin } from '../../lib/webrtc/logic/directJoin';
import { isShareableRelayUrl } from '../../lib/shareableRelay';
import { getRoomKey, roomKeyParam } from '../../modules/sync/roomKeys';

export interface BuildDeviceConnectionUrlOptions {
  baseUrl?: string;
  clientPath: string;
  partyId: string;
  trackerUrls?: string[];
  /**
   * The party code is a party-lobby room (#647): the link opens the lobby (`/party#/party?room=`)
   * and the lobby forwards the phone to the game; trackers ride along in the link.
   */
  lobby?: boolean;
  /** Lobby links: the room's end-to-end key for the fragment (ADR 0009); default: stored key. */
  roomKey?: string | null;
  /** Lobby links: join data of the host's room listener (ADR-0014), so one scan needs no server. */
  directJoin?: DirectJoin | null;
  /** Lobby links: the companion server in use, as in the lobby's own invite (`gameRelay`). */
  relayUrl?: string | null;
}

export function buildDeviceConnectionUrl({
  baseUrl,
  clientPath,
  partyId,
  trackerUrls = [],
  lobby = false,
  roomKey = lobby ? getRoomKey(partyId) : null,
  directJoin = null,
  relayUrl = null,
}: BuildDeviceConnectionUrlOptions): string {
  const defaultOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost';

  let cleanBaseUrl = baseUrl;
  if (!cleanBaseUrl || !cleanBaseUrl.startsWith('http')) {
    cleanBaseUrl = defaultOrigin;
  }

  let url: URL;
  try {
    url = new URL(`${cleanBaseUrl}${clientPath}`);
  } catch {
    url = new URL(`${defaultOrigin}${clientPath}`);
  }

  if (lobby && partyId) {
    // The path opens the page; the parameters stay in the fragment (room key, ADR 0009).
    url = new URL(`${url.origin}/party`);
    url.hash = `/party?room=${encodeURIComponent(partyId)}${roomKeyParam(roomKey)}`;
    if (isShareableRelayUrl(relayUrl)) url.hash += `&gameRelay=${encodeURIComponent(relayUrl)}`;
  } else if (partyId) {
    url.searchParams.set('party', partyId);
  }

  let targetHost = '';
  try {
    targetHost = new URL(cleanBaseUrl).hostname;
  } catch {
    // Ignore invalid host URL parsing
  }

  trackerUrls.forEach((tracker: string) => {
    let resolvedTracker = tracker;
    if (targetHost && (tracker.includes('localhost') || tracker.includes('127.0.0.1'))) {
      resolvedTracker = tracker.replace('localhost', targetHost).replace('127.0.0.1', targetHost);
    }
    if (!resolvedTracker.includes('localhost') && !resolvedTracker.includes('127.0.0.1')) {
      if (lobby && partyId) url.hash += `&tracker=${encodeURIComponent(resolvedTracker)}`;
      else url.searchParams.append('tracker', resolvedTracker);
    }
  });

  const link = url.toString();
  return lobby && partyId && directJoin ? withDirectJoin(link, directJoin) : link;
}
