import fs from 'node:fs';
import path from 'node:path';
import { inSongFolder } from './songFolder';
import type { Song } from '../../../core/types';

const songMediaFiles = (s: Song): (string | null)[] => [
  s.txtPath,
  s.audio,
  s.originalAudio,
  s.instrumentalAudio,
  s.vocalsAudio,
  s.video,
  s.cover,
  s.background,
];

/**
 * Removes a song from disk: its whole folder. When `others` lie in it, they stay (#1290): with
 * songs in subfolders only the folder's own files go; with another song in the same folder, or in
 * a library root, only the files this song names and no other one uses.
 */
export async function deleteSongFromDisk(
  song: Song,
  safeFolder: string,
  isLibraryRoot: boolean,
  others: Song[] = [],
): Promise<void> {
  const folder = path.resolve(song.folder);
  const sharesFolder = others.some((s) => path.resolve(s.folder) === folder);
  await inSongFolder(safeFolder, async () => {
    if (!isLibraryRoot && others.length === 0) {
      await fs.promises.rm(safeFolder, { recursive: true, force: true });
      return;
    }
    const files =
      isLibraryRoot || sharesFolder
        ? [song.txtPath, song.audio, song.video, song.cover, song.background]
        : (await fs.promises.readdir(safeFolder, { withFileTypes: true }))
            .filter((entry) => !entry.isDirectory())
            .map((entry) => path.join(folder, entry.name));
    const shared = new Set(others.flatMap(songMediaFiles));
    for (const file of files) {
      if (file && !shared.has(file) && fs.existsSync(file)) await fs.promises.unlink(file);
    }
  });
}
