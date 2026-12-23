import fs from 'node:fs';
import path from 'node:path';
import { isInsideDir } from '../../../utils/helpers';
import { marksPathFor } from '../../../utils/scoreFiles';
import { SEPARATION_FAILURE_FILE } from './separationFailure';
import { SONG_META_FILE, inSongFolder } from './songFolder';
import { clearMetaId } from './songMetaId';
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

/** Absolute paths of the files the headers of the song's `.txt` name (`#MP3:`, `#VOCALS:` …). */
const filesNamedInTxt = (song: Song): Set<string> =>
  new Set(
    song.txtContent.split('\n').flatMap((line) => {
      // trimmed first: `.` does not match the `\r` of a file with Windows line ends
      const value = /^#[^:]+:(.*)$/
        .exec(line.trim())?.[1]
        .trim()
        .replace(/^["']|["']$/g, '');
      return value ? [path.resolve(song.folder, value)] : [];
    }),
  );

/**
 * The files that surely are this song's: its `.txt` and what that names. The scan also guesses stems
 * by file name; those can belong to a song it could not read, so they do not count.
 */
function ownFiles(song: Song): string[] {
  const named = filesNamedInTxt(song);
  return songMediaFiles(song).filter(
    (file): file is string => !!file && (file === song.txtPath || named.has(path.resolve(file))),
  );
}

/** What else makes a folder a song (sheet music, `song.json`); left there, the song came back. */
const folderSongFiles = (song: Song): string[] => [
  ...song.folderScores.flatMap((s) => [s.path, marksPathFor(s.path)]),
  path.join(song.folder, SONG_META_FILE),
  path.join(song.folder, SEPARATION_FAILURE_FILE),
];

/**
 * Removes a song from disk: its whole folder. When `others` lie in it or below it (#1290, #1291), or
 * it is a library root, only files that surely are this song's and that no other one uses go; a
 * file that cannot be assigned stays.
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
    const files = ownFiles(song);
    if (!isLibraryRoot && !sharesFolder) files.push(...folderSongFiles(song));
    const shared = new Set(others.flatMap(songMediaFiles));
    for (const file of files) {
      // a header can name a file elsewhere (`#MP3:../Other/x.mp3`): that one is not this song's
      if (shared.has(file) || !isInsideDir(path.resolve(file), folder)) continue;
      await fs.promises.rm(file, { force: true });
    }
    // the next `.txt` in the folder keeps its own id
    if (sharesFolder && !isLibraryRoot) await clearMetaId(folder, song.id);
  });
}
