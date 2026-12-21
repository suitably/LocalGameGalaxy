import type { DownloadJob, Song, SongSource } from '../../../core/types';
import { addOrUpdateSongInCache } from './scanner';
import { isLibraryRoot } from './songArchive';
import { inSongFolder, songMetaOf, writeSongMeta } from './songFolder';
import { readSource } from './songSource';

/**
 * Remembers in `song.json` where a download fetched the song from (USDB id, YouTube URL), so a
 * "played tonight" recipe can name the exact source (ADR-0015, Q41). Values of an earlier
 * download stay unless this one has its own; other fields of the file are kept.
 */
async function recordSongSource(song: Song, source: SongSource): Promise<void> {
  const clean = readSource(source);
  if (!clean) return;
  await inSongFolder(song.folder, async () => {
    const meta = await songMetaOf(song);
    await writeSongMeta(song.folder, { ...meta, source: { ...meta.source, ...clean } });
  });
}

/**
 * Writes the download's origin into `song.json` and the cached song. A loose song in a library
 * root has no folder of its own and gets none; a failure here never fails the download.
 */
export async function rememberSource(
  job: DownloadJob,
  song: Song,
  youtubeUrl: string,
): Promise<void> {
  if (isLibraryRoot(song.folder)) return;
  try {
    await recordSongSource(song, { ...(job.usdbId ? { usdbId: job.usdbId } : {}), youtubeUrl });
    await addOrUpdateSongInCache(song.txtPath);
  } catch (e) {
    console.warn('[Download] Could not store the song source:', e);
  }
}
