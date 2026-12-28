import path from 'node:path';
import { SONG_META_FILE, inSongFolder, newSongId, readSongMeta, writeSongMeta } from './songFolder';
import type { SongMeta } from './songFolder';
import { copySongId, firstTxtOf, ownsMetaId } from './songIds';
import { logUnusableMeta } from './songMetaFile';
import type { Song } from '../../../core/types';

/**
 * A valid `song.json` id is the song's id, with or without `.txt` (it survives a `.txt` being
 * added or the folder renamed); only the folder's first `.txt` takes it, so ids stay unique.
 */
export function storedSongId(meta: SongMeta | null, dirFiles: string[], txtPath: string): string {
  return meta?.id && firstTxtOf(dirFiles) === path.basename(txtPath) ? meta.id : '';
}

/** For a change that also works without `song.json`: one that cannot be used is logged, then null. */
export const readMetaOrLog = (folder: string): Promise<SongMeta | null> =>
  readSongMeta(folder).catch((e: unknown) => {
    logUnusableMeta(e);
    return null;
  });

/**
 * Takes `id` out of the folder's `song.json`, so the first `.txt` does not get the id of another
 * song (one that is deleted, or a later `.txt` that had it first). Call it inside `inSongFolder`.
 * A `song.json` that cannot be used is logged and stays as it is.
 */
export async function clearMetaId(folder: string, id: string): Promise<void> {
  const meta = await readMetaOrLog(folder);
  if (meta?.id === id) await writeSongMeta(folder, { ...meta, id: '' });
}

/** Replaces an id from before #1290 in the song's `song.json`, so the new one survives a rename. */
export async function replaceLegacyMetaId(song: Song): Promise<void> {
  if (!song.legacyId) return;
  await inSongFolder(song.folder, async () => {
    // the scan has logged a file that cannot be used
    const meta = await readSongMeta(song.folder).catch(() => null);
    if (!meta || meta.id !== song.legacyId) return;
    await writeSongMeta(song.folder, { ...meta, id: song.id });
  }).catch((e: unknown) =>
    console.warn(
      `[Scanner] Could not update ${SONG_META_FILE} in ${song.folder}:`,
      e instanceof Error ? e.message : e,
    ),
  );
}

/** A copied folder carries the same `song.json` id: the later one (by path) gets a new id. */
export async function dedupeSongIds(songs: Song[]): Promise<void> {
  const seen = new Set<string>();
  for (const song of [...songs].sort((a, b) => a.folder.localeCompare(b.folder))) {
    if (!seen.has(song.id)) {
      seen.add(song.id);
      continue;
    }
    const meta = await readSongMeta(song.folder).catch(() => null);
    if (!meta || meta.id !== song.id || !(await ownsMetaId(song))) {
      // the id is not stored for this song (same folder in two libraries) or cannot be replaced
      // (unusable `song.json`): the path decides
      song.id = copySongId(song);
      seen.add(song.id);
      continue;
    }
    song.id = newSongId();
    seen.add(song.id);
    await writeSongMeta(song.folder, { ...meta, id: song.id }).catch(() => undefined);
  }
}
