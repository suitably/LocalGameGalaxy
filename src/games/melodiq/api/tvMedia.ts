/**
 * What the host asks its companion server for so a TV can play a song [ID: LIB-MELODIQ-TV-MEDIA]
 */
import {
  CompanionRequestError,
  fetchUnread,
  received,
} from '../../../lib/companion/companionRequest';
import { fileTurns } from '../../../lib/companion/fileTurns';
import { mediaFileName } from '../logic/tvSongData';
import { melodiqFetchDirect } from './melodiqFetch';

/** The song waits for the answer; without one the TV gets the files. */
const KEY_TIMEOUT_MS = 5000;

/** A short-lived key that opens only the server's media (#2159); null when there is none. */
export async function requestMediaKey(): Promise<string | null> {
  try {
    const answer = await melodiqFetchDirect<{ key?: unknown } | null>('/api/media-key', {
      method: 'POST',
      timeoutMs: KEY_TIMEOUT_MS,
    });
    return typeof answer?.key === 'string' && answer.key ? answer.key : null;
  } catch (e) {
    // A server from before #2159 has no such route
    if (!(e instanceof CompanionRequestError && e.lacksRoute)) {
      console.warn('[Melodiq TV] No media key from the server, sending the files instead:', e);
    }
    return null;
  }
}

/** Shared by all screens: each loads up to five files of a song. */
const inTurn = fileTurns();

/**
 * A media file of the server. With `maxVideoBytes` it is a video, which the TV can do without:
 * null when it is larger or cannot be loaded. Any other file that cannot be loaded rejects.
 */
export async function loadCompanionMedia(
  url: string,
  maxVideoBytes?: number,
): Promise<File | null> {
  try {
    return await inTurn(() =>
      fetchUnread(url, {}, async (res, heard) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (Number(res.headers.get('content-length')) > (maxVideoBytes ?? Infinity)) {
          await res.body?.cancel();
          return null;
        }
        const blob = await (await received(res, heard)).blob();
        return new File([blob], mediaFileName(url), { type: blob.type });
      }),
    );
  } catch (e) {
    if (maxVideoBytes === undefined) throw e;
    console.warn('[Melodiq TV] The video could not be loaded for the TV:', e);
    return null;
  }
}
