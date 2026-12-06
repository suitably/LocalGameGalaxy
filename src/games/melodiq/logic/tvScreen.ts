/**
 * Network TV screen for Melodiq [ID: LOGIC-MELODIQ-TV-SCREEN]
 *
 * A TV opens `/games/melodiq/tv?role=screen&party=<id>&tracker=…` and joins the host's WebRTC
 * party as a read-only screen (device id `screen-…`, `src/lib/webrtc/logic/screenPeer.ts`). The
 * host sends it the same TV control messages as a TV window or a cast TV (`syncChannels.ts`),
 * wrapped in `melodiq.tv` frames; messages above the data-channel size go in chunks. A local
 * song's files (`tvMediaTransfer.ts`) follow as `melodiq.tv.media` frames, one base64 chunk each.
 */
import { fromBase64Url, toBase64Url } from '../../../modules/sync';
import { ApiChunkBuffer } from './apiChunkBuffer';
import type { TvControlMessage } from './syncChannels';

export const TV_SCREEN_PATH = '/games/melodiq/tv';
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
