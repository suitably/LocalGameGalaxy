/**
 * Network TV screen for Melodiq [ID: LOGIC-MELODIQ-TV-SCREEN]
 *
 * A TV opens `/games/melodiq/tv?role=screen&party=<id>&tracker=…` and joins the host's WebRTC
 * party as a read-only screen (device id `screen-…`, `src/lib/webrtc/logic/screenPeer.ts`). The
 * host sends it the same TV control messages as TV control messages (`syncChannels.ts`),
 * wrapped in `melodiq.tv` frames; messages above the data-channel size go in chunks. A local
 * song's files (`tvMediaTransfer.ts`) follow as `melodiq.tv.media` frames, one base64 chunk each.
 */
import { fromBase64Url, toBase64Url } from '../../../modules/sync';
import { safeHttpLink } from '../../../lib/url/safeUrl';
import { ApiChunkBuffer } from './apiChunkBuffer';
import type { TvControlMessage } from './syncChannels';

const TV_SCREEN_PATH = '/games/melodiq/tv';
/** Wire type of a TV control message on the WebRTC data channel. */
const TV_SCREEN_FRAME = 'melodiq.tv';
/** Characters per chunk, as the host's API responses (`handleHostApiRequest.ts`). */
const TV_SCREEN_CHUNK_CHARS = 16000;
/** Wire type of one binary media chunk (`encodeTvChunk`) on the data channel. */
const TV_SCREEN_MEDIA_FRAME = 'melodiq.tv.media';
/** Media bytes per chunk: with its header, in base64 it stays below `TV_SCREEN_CHUNK_CHARS`. */
export const TV_SCREEN_MEDIA_CHUNK_BYTES = 11 * 1024;
/**
 * Larger videos stay on the host: over a data channel (base64, about 2-10 MB/s) they would hold
 * the song for minutes, and a TV browser keeps them in memory. The TV shows the background.
 */
export const TV_SCREEN_MAX_VIDEO_BYTES = 64 * 1024 * 1024;

const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i;

function trackerForScreen(tracker: string, hostName: string): string | null {
  let url: URL;
  try {
    url = new URL(tracker);
  } catch {
    return null;
  }
  // The host's own tracker: reachable from the TV only under the host's network name. A screen
  // URL on a loopback origin opens on this machine only, where the tracker stays as it is.
  if (!LOOPBACK.test(url.hostname) || !hostName || LOOPBACK.test(hostName)) return tracker;
  url.hostname = hostName;
  return url.toString().replace(/\/$/, '');
}

function hostNameOf(origin: string): string {
  try {
    return new URL(origin).hostname;
  } catch {
    return '';
  }
}

/**
 * Route a TV opens to join the party as a screen. Trackers on loopback addresses get the host
 * name of `screenOrigin` (where the TV opens the app); unparseable tracker URLs are left out.
 */
export function buildMelodiqScreenRoute(
  partyId: string,
  trackerUrls: readonly string[],
  screenOrigin = '',
): string {
  const hostName = hostNameOf(screenOrigin);
  const q = new URLSearchParams({ role: 'screen', party: partyId });
  for (const tracker of trackerUrls) {
    const resolved = trackerForScreen(tracker, hostName);
    if (resolved && !q.getAll('tracker').includes(resolved)) q.append('tracker', resolved);
  }
  return `${TV_SCREEN_PATH}?${q.toString()}`;
}

/** The party a screen route joins, or null when the page is not a network screen. */
export function parseMelodiqScreenRoute(params: URLSearchParams): { partyId: string } | null {
  if (params.get('role') !== 'screen') return null;
  const partyId = (params.get('party') || params.get('partyId') || '').trim().toUpperCase();
  return partyId ? { partyId } : null;
}

/** One TV control message, whole or as one chunk of its JSON text. */
export type TvScreenFrame =
  | { type: typeof TV_SCREEN_FRAME; message: TvControlMessage }
  | { type: typeof TV_SCREEN_FRAME; id: string; index: number; total: number; chunk: string };

/** The frames that carry `message`; `id` names the chunks of one message. */
export function encodeTvScreenFrames(
  message: TvControlMessage,
  id: string,
  maxChars = TV_SCREEN_CHUNK_CHARS,
): TvScreenFrame[] {
  const json = JSON.stringify(message);
  if (json.length <= maxChars) return [{ type: TV_SCREEN_FRAME, message }];
  const total = Math.ceil(json.length / maxChars);
  return Array.from({ length: total }, (_, index) => ({
    type: TV_SCREEN_FRAME,
    id,
    index,
    total,
    chunk: json.slice(index * maxChars, (index + 1) * maxChars),
  }));
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

const asMessage = (v: unknown): TvControlMessage | null =>
  isRecord(v) && typeof v.type === 'string' ? { type: v.type, payload: v.payload } : null;

/** Reads `melodiq.tv` frames back into TV control messages (one reader per link). */
export class TvScreenFrameReader {
  private readonly chunks = new ApiChunkBuffer();

  /** The message `raw` completes, or null (another wire message, a partial or a broken one). */
  read(raw: unknown): TvControlMessage | null {
    if (!isRecord(raw) || raw.type !== TV_SCREEN_FRAME) return null;
    if ('message' in raw) return asMessage(raw.message);
    const { id, index, total, chunk } = raw;
    if (
      typeof id !== 'string' ||
      typeof chunk !== 'string' ||
      !Number.isInteger(index) ||
      !Number.isInteger(total) ||
      (index as number) < 0 ||
      (index as number) >= (total as number)
    ) {
      return null;
    }
    const result = this.chunks.add(id, index as number, total as number, chunk);
    return result.status === 'complete' ? asMessage(result.payload) : null;
  }
}

export interface TvScreenMediaFrame {
  type: typeof TV_SCREEN_MEDIA_FRAME;
  data: string;
}

/** One binary media chunk as a JSON frame (the data channel carries NDJSON text only). */
export const encodeTvScreenMediaFrame = (chunk: ArrayBuffer): TvScreenMediaFrame => ({
  type: TV_SCREEN_MEDIA_FRAME,
  data: toBase64Url(new Uint8Array(chunk)),
});

/** The chunk a media frame carries, or null for any other or a broken message. */
export function readTvScreenMediaFrame(raw: unknown): ArrayBuffer | null {
  if (!isRecord(raw) || raw.type !== TV_SCREEN_MEDIA_FRAME || typeof raw.data !== 'string') {
    return null;
  }
  try {
    return fromBase64Url(raw.data).buffer;
  } catch {
    return null;
  }
}

/**
 * What the TV page knows about the host's party: enough to join it and to draw the join QR code.
 * The page never reads it from storage (a remote screen has none): it comes from the page URL
 * and the host's `HOST_SESSION_INFO`.
 */
export interface TvScreenSession {
  partyId: string;
  activeTrackerUrls: string[];
  baseUrl: string;
  /**
   * The host's invite into its party room, or null while it has none (the QR code is the direct
   * phone link then). It carries the room key: keep it in memory, never store or log it.
   */
  roomUrl: string | null;
}

const nonEmptyStrings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : [];

/**
 * The session from a screen route (`role=screen&party=…&tracker=…`); the page's own origin is the
 * base until the host sends its own. A URL without `role=screen` (an old popup window link) has
 * no party: that page has no transport and only explains how to connect.
 */
export function tvScreenSessionFromUrl(params: URLSearchParams, origin: string): TvScreenSession {
  return {
    partyId: parseMelodiqScreenRoute(params)?.partyId ?? '',
    activeTrackerUrls: [...new Set(nonEmptyStrings(params.getAll('tracker')))],
    baseUrl: origin,
    roomUrl: null,
  };
}

/**
 * `HOST_SESSION_INFO` (`{ partyId, trackerUrls, baseUrl, roomUrl }`, also `PLAY_SONG.sessionInfo`)
 * over the session the screen has. Missing, empty or malformed fields keep the old value, but
 * without a valid `roomUrl` there is no room to join (closed, or a host that does not send it).
 * An unchanged session returns `prev` itself (no re-render).
 */
export function mergeHostSessionInfo(prev: TvScreenSession, info: unknown): TvScreenSession {
  if (!isRecord(info)) return prev;
  const partyId =
    typeof info.partyId === 'string' && info.partyId.trim() ? info.partyId.trim() : prev.partyId;
  const trackers = nonEmptyStrings(info.trackerUrls);
  const activeTrackerUrls = trackers.length > 0 ? trackers : prev.activeTrackerUrls;
  const baseUrl = typeof info.baseUrl === 'string' && info.baseUrl ? info.baseUrl : prev.baseUrl;
  const roomUrl = safeHttpLink(info.roomUrl);
  const same =
    partyId === prev.partyId &&
    baseUrl === prev.baseUrl &&
    roomUrl === prev.roomUrl &&
    activeTrackerUrls.length === prev.activeTrackerUrls.length &&
    activeTrackerUrls.every((url, i) => url === prev.activeTrackerUrls[i]);
  return same ? prev : { partyId, activeTrackerUrls, baseUrl, roomUrl };
}
