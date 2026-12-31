import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../../../core/types';
import { hashFile } from '../hash';
import { PullError } from '../pullClient';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../../plugins/melodiq/services/scanner';
import { isLibraryRoot } from '../../../plugins/melodiq/services/songArchive';
import { findSongById } from '../../../plugins/melodiq/services/songIds';
import { SONG_META_FILE } from '../../../plugins/melodiq/services/songFolder';
import { localRecording, stemsOf } from './recording';
import type { ProcessRequestBody } from './types';

export interface UploadFile {
  name: string;
  path: string;
  size: number;
}

/** The song of this server that can be sent for separation, or why it cannot. */
export async function separableSong(songId: string) {
  const song = findSongById(getSongCache(), songId);
  if (!song?.txtPath) throw new PullError('This song is not in the library.');
  if (stemsOf(song)) throw new PullError('This song already has separated vocals.');
  const recording = await localRecording(song);
  if (!recording) throw new PullError('This song has no recording in its folder.');
  return { song, recording };
}

/** The song's recording, `.txt`, `song.json` and pictures, with their hashes. */
export async function songUpload(
  song: Song,
  recording: { name: string },
): Promise<{ body: ProcessRequestBody; files: UploadFile[] }> {
  const pictures = [song.cover, song.background]
    .filter((p): p is string => !!p && path.isAbsolute(p))
    .filter((p) => path.dirname(path.resolve(p)) === path.resolve(song.folder))
    .map((p) => path.basename(p));
  const txtFile = path.basename(song.txtPath);
  const files: (UploadFile & { sha256: string })[] = [];
  for (const name of new Set([txtFile, recording.name, SONG_META_FILE, ...pictures])) {
    const file = path.join(song.folder, name);
    // a link is not followed out of the song folder
    const stat = await fs.promises.lstat(file).catch(() => null);
    if (stat?.isFile()) {
      files.push({ name, path: file, size: stat.size, sha256: await hashFile(file) });
    }
  }
  return {
    files,
    body: {
      type: 'separate',
      title: song.title,
      artist: song.artist,
      folder: isLibraryRoot(song.folder) ? '' : path.basename(song.folder),
      txtFile,
      recording: recording.name,
      files: files.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
    },
  };
}
