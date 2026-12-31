import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache, refreshSongFolder } from '../../plugins/melodiq/services/scanner';
import {
  inSongFolder,
  readSongMeta,
  writeSongMeta,
} from '../../plugins/melodiq/services/songFolder';

const songsIn = (folder: string) =>
  getSongCache().filter((s) => path.resolve(s.folder) === path.resolve(folder));

/**
 * A copied song keeps the id it has on the other server, so that favourites, playlists and scores
 * made while it was streamed still mean it. The id is made of the folder's place in the library,
 * which may differ here: then it is written into `song.json`, where an id wins. Only for a folder
 * that the copy created.
 */
export async function keepSongId(folder: string, id: string): Promise<void> {
  const [first] = songsIn(folder);
  if (!first || songsIn(folder).some((s) => s.id === id)) return;
  try {
    await inSongFolder(folder, async () => {
      const meta = await readSongMeta(folder);
      await writeSongMeta(folder, {
        version: 1,
        title: first.title,
        artist: first.artist,
        labels: {},
        parts: {},
        ...meta,
        id,
      });
    });
    await refreshSongFolder(folder);
  } catch (e: unknown) {
    console.warn('[Share] The copied song got a new id:', e instanceof Error ? e.message : e);
  }
}
