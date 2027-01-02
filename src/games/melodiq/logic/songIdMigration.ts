/**
 * Moves what this browser keeps per song from former ids to the current ones
 * [ID: LOGIC-MELODIQ-SONG-ID-MIGRATION]
 *
 * The companion server names each song's former ids: `legacyId` from before #1290, which several
 * songs could share (the entry is then kept for all of them), and `garbledId` from when it did not
 * read the umlauts of a Windows-1252 `.txt` (#2604). The server moves its own favourites and playlists.
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import db, { type Score } from '../db';

/** Former id -> the songs that had it. An id that is in use now is left out: it means that song. */
export function formerSongIds(songs: readonly Record<string, unknown>[]): Map<string, string[]> {
  const inUse = new Set(songs.map((s) => s.id));
  const former = new Map<string, string[]>();
  for (const { id, legacyId, garbledId } of songs) {
    if (typeof id !== 'string') continue;
    for (const old of [legacyId, garbledId]) {
      if (typeof old !== 'string' || !old || inUse.has(old)) continue;
      former.set(old, [...(former.get(old) ?? []), id]);
    }
  }
  return former;
}

/** The list with former ids replaced in place; the same array when it has none. */
export const toCurrentSongIds = (ids: string[], former: Map<string, string[]>): string[] =>
  ids.some((id) => former.has(id))
    ? [...new Set(ids.flatMap((id) => former.get(id) ?? [id]))]
    : ids;

/** The rows to write for scores with a former id: the row itself, plus one per further song. */
export const toCurrentScores = (scores: Score[], former: Map<string, string[]>): Score[] =>
  scores.flatMap((score) => {
    const { id, ...row } = score;
    return (former.get(score.songId) ?? []).map((songId, i) =>
      i === 0 ? { ...row, songId, id } : { ...row, songId },
    );
  });

function migrateFavorites(former: Map<string, string[]>): boolean {
  const ids = storage.getJson<unknown>(STORAGE_KEYS.MELODIQ_FAVORITES, null);
  if (!Array.isArray(ids)) return false;
  const next = toCurrentSongIds(ids, former);
  if (next === ids) return false;
  storage.setJson(STORAGE_KEYS.MELODIQ_FAVORITES, next);
  return true;
}

/**
 * Runs with every fresh server list, before it is shown; without former ids it changes nothing.
 * True when device favourites or playlists changed.
 */
export async function migrateStoredSongIds(
  songs: readonly Record<string, unknown>[],
): Promise<boolean> {
  const former = formerSongIds(songs);
  if (former.size === 0) return false;
  let changed = migrateFavorites(former);
  // one transaction: a second tab or a crash never sees half of it
  await db.transaction('rw', db.scores, db.playlists, async () => {
    const stored = await db.scores.orderBy('songId').uniqueKeys();
    const old = stored.filter((id): id is string => typeof id === 'string' && former.has(id));
    if (old.length > 0) {
      const scores = await db.scores.where('songId').anyOf(old).toArray();
      await db.scores.bulkPut(toCurrentScores(scores, former));
    }
    for (const playlist of await db.playlists.toArray()) {
      const next = toCurrentSongIds(playlist.songs, former);
      if (next === playlist.songs) continue;
      await db.playlists.update(playlist.id, { songs: next });
      changed = true;
    }
  });
  return changed;
}
