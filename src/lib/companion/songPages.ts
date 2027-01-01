/**
 * The whole song list of a companion server, which answers a limited number of songs at once
 * [ID: LIB-COMPANION-SONG-PAGES]
 */
import { isRecord } from '../utils/isRecord';

/** Songs in one answer of `GET /api/songs`, at most and without `limit` (`routes/songs.ts`). */
export const SONGS_PER_ANSWER = 10_000;

const idOf = (song: unknown) => (isRecord(song) ? song.id : undefined);

/**
 * Asks for the list at `path` (with a query), page by page (#2591). Only a page that is exactly full
 * has a next one: a party host and the Android app answer with all their songs, whatever the page.
 * A song that a scan moved to the next page meanwhile is taken once. Rejects when a page does.
 */
export async function allSongPages(
  path: string,
  ask: (path: string) => Promise<unknown>,
): Promise<unknown[]> {
  const songs: unknown[] = [];
  const known = new Set<unknown>();
  for (let page = 1; ; page++) {
    const answer = await ask(page === 1 ? path : `${path}&page=${page}`);
    // Anything else is no song list; taken as an empty one it would replace a stored list
    if (!Array.isArray(answer)) throw new Error('Unexpected song list from the server');
    // Ids are compared with earlier pages only: two songs of one page may share an id (#1290)
    const added = answer.filter((song) => !known.has(idOf(song)));
    for (const song of added) {
      songs.push(song);
      const id = idOf(song);
      if (id !== undefined) known.add(id);
    }
    if (answer.length !== SONGS_PER_ANSWER || added.length === 0) return songs;
  }
}
