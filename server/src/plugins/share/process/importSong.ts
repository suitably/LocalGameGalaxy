import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../../../core/types';
import { recordingOf } from '../pullMerge';
import { targetFolderName } from '../pullPlan';
import { namesOnlyOwnFiles } from './songPaths';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache, refreshSongFolder } from '../../../plugins/melodiq/services/scanner';
import type { ProcessRequestBody } from './types';

/**
 * Makes the uploaded folder a normal song of the library, in one rename. Returns the error text
 * when its `.txt` is no song or plays another recording than the one announced.
 */
export async function importSong(
  root: string,
  staging: string,
  body: ProcessRequestBody,
): Promise<Song | string> {
  const txt = await fs.promises.readFile(path.join(staging, body.txtFile), 'utf-8');
  if (recordingOf(txt) !== body.recording) return 'The song file plays another recording.';
  if (!namesOnlyOwnFiles(txt)) return 'The song file names a file outside its folder.';
  const base = targetFolderName({ folder: body.folder, title: body.title, creator: body.artist });
  let folder = path.join(root, base);
  for (let i = 2; fs.existsSync(folder); i++) folder = path.join(root, `${base} (${i})`);
  await fs.promises.rename(staging, folder);
  await refreshSongFolder(folder);
  const txtPath = path.join(folder, body.txtFile);
  const song = getSongCache().find((s) => s.txtPath === txtPath);
  if (song) return song;
  await fs.promises.rm(folder, { recursive: true, force: true });
  await refreshSongFolder(folder);
  return 'The song file could not be read.';
}
