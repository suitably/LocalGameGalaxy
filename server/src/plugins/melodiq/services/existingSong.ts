import fs from 'node:fs';
import path from 'node:path';
import type { DownloadJob, Song } from '../../../core/types';
import { downloadTarget } from './downloadTarget';
import { RECORDING_EXTENSIONS, VIDEO_EXTENSIONS } from './songFolder';

/**
 * Downloads into the folder of a song that is there already (#2227): every key may add a recording
 * to a song that has none, replacing one needs `allowSongEditing`
 * [ID: SERVER-MELODIQ-EXISTING-SONG]
 */

export const SONG_EXISTS =
  'Permission denied: this song is already there, and changing it needs the right to change song files';

const SONG_FILE_EXTENSIONS = ['.txt', ...RECORDING_EXTENSIONS, ...VIDEO_EXTENSIONS];

const isSongFile = (file: string): boolean =>
  !file.startsWith('.') && SONG_FILE_EXTENSIONS.includes(path.extname(file).toLowerCase());

/** True when the job may not go on: its folder has a `.txt`, a recording or a video by now. */
export function changesSongWithoutRight(job: DownloadJob): boolean {
  if (job.mayEditSongs) return false;
  try {
    return fs.readdirSync(downloadTarget(job).songDir).some(isSongFile);
  } catch (e: unknown) {
    return (e as NodeJS.ErrnoException).code !== 'ENOENT'; // unreadable: it may have a song
  }
}

/** Ends a job that waited or ran while its folder got a song, before it changes a file there. */
export function assertMayChangeSong(job: DownloadJob): void {
  if (changesSongWithoutRight(job)) throw new Error(SONG_EXISTS);
}

const realPath = (dir: string): string | null => {
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return null;
  }
};

/**
 * A job that names the folder of a song without `.txt`, and not its id, is one for that song: the
 * new `.txt` gets the song's name, title and artist, not those of the request.
 */
export function forSongOfFolder(job: DownloadJob, songs: readonly Song[]): DownloadJob {
  if (job.songId) return job;
  const { songDir } = downloadTarget(job);
  const folder = realPath(songDir);
  const song = folder && songs.find((s) => !s.karaoke && realPath(s.folder) === folder);
  if (!song) return job;
  return {
    ...job,
    songId: song.id,
    targetDir: songDir,
    safeName: path.basename(songDir),
    title: song.title,
    artist: song.artist || job.artist,
  };
}
