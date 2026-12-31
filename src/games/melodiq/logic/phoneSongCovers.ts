/**
 * Covers of the host's songs on a phone [ID: LOGIC-MELODIQ-PHONE-SONG-COVERS] (#1735)
 *
 * The host's song list has no cover URLs with the host's key. A row that is on screen asks the
 * host for its cover instead and gets the small `data:` thumbnail the host makes.
 */
import { melodiqFetch } from '../api/melodiqFetch';

/** Covers the host sent, by song id; a song without one is asked for again when it is shown. */
const covers = new Map<string, string>();
const pending = new Map<string, Promise<string | undefined>>();

/** The cover this phone already has, if any (no request). */
export const cachedHostCover = (songId: string): string | undefined => covers.get(songId);

/** Asks the host once per song at a time; resolves to undefined when it has no cover to give. */
export function loadHostCover(songId: string): Promise<string | undefined> {
  const known = covers.get(songId);
  if (known) return Promise.resolve(known);
  let request = pending.get(songId);
  if (!request) {
    request = melodiqFetch<{ cover?: unknown } | null>(
      `/api/songs/${encodeURIComponent(songId)}?cover=1`,
    )
      .then((answer) => {
        const cover = typeof answer?.cover === 'string' ? answer.cover : undefined;
        if (cover) covers.set(songId, cover);
        return cover;
      })
      .catch(() => undefined) // an older host, or the link dropped: the row keeps its icon
      .finally(() => pending.delete(songId));
    pending.set(songId, request);
  }
  return request;
}
