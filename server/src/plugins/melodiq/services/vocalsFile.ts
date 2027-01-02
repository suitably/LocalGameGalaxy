import fs from 'node:fs';
import path from 'node:path';
import { insideFolder } from './insideFolder';
import { readFolderAudio, withoutAudioOfOthers } from './folderAudio';
import { readSongTxt } from './songTxtEncoding';

/** The vocals the AI sync aligns a song's lyrics to [ID: SERVER-MELODIQ-VOCALS-FILE] */

const VOCALS_FILE = /vocals.*\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i;

/**
 * The separated vocals of a song: `queued` (known when the job was queued), what its `.txt` names,
 * or a file with `vocals` in its name. Null when it has none. The vocals of another song in the
 * folder never count (#1336): the sync would rewrite the note timings from them.
 */
export async function findVocalsFile(
  txtPath: string,
  queued?: string | null,
): Promise<string | null> {
  const songDir = path.dirname(txtPath);
  const dirFiles = await fs.promises.readdir(songDir);
  const folderAudio = await readFolderAudio(songDir, dirFiles);
  const ownOf = (files: string[]) =>
    withoutAudioOfOthers(songDir, files, path.basename(txtPath), folderAudio);

  if (queued) {
    const file = path.basename(queued);
    if (fs.existsSync(path.join(songDir, file)) && ownOf([file]).length > 0) return file;
  }

  const txt = await readSongTxt(txtPath);
  for (const line of txt.split('\n')) {
    if (!line.trim().toUpperCase().startsWith('#VOCALS:')) continue;
    const named = line.slice(line.indexOf(':') + 1).trim();
    if (!named) return null; // the song has no stems (`replacedStems.ts`)
    if (insideFolder(songDir, named) && fs.existsSync(path.join(songDir, named))) return named;
  }

  return ownOf(dirFiles).find((file) => VOCALS_FILE.test(file)) ?? null;
}
