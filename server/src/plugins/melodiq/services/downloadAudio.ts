import fs from 'node:fs';
import path from 'node:path';
import { audioOfOtherTxts, fileKey } from './folderAudio';
import { isNumberedName } from './mediaFileName';
import { isStemFile, namedAudio } from './songAudio';
import { readSongTxt } from './songTxtEncoding';
import { headerValue } from './ultrastarTxt';

/**
 * Where the new recording of a song goes. Another `.txt` of the folder (a duet) can name the old
 * one: that song keeps its file, the new one gets a free name (#1341) [ID: SERVER-MELODIQ-DOWNLOAD-AUDIO]
 */

/** True when `files` (keys) has audio called `name`, or the stems audio-separator makes from that. */
function hasAudioNamed(songDir: string, files: Iterable<string>, name: string): boolean {
  const base = fileKey(songDir, name);
  return [...files].some((file) => {
    const { dir, name: fileName } = path.parse(file);
    return path.join(dir, fileName) === base || (isStemFile(file) && file.startsWith(`${base}_(`));
  });
}

/** The recording a `.txt` names, when an earlier download gave it a free name; else null. */
function earlierFreeName(txt: string, safeName: string): string | null {
  const recording =
    headerValue(txt, 'ORIGINAL') || headerValue(txt, 'ORIGINALAUDIO') || namedAudio(txt);
  const { name, ext } = path.parse(recording);
  const isFreeName = ext === '.m4a' && isNumberedName(name, safeName);
  return isFreeName && recording === `${name}${ext}` ? name : null;
}

/** `<name> (2)`, `<name> (3)` …: the first one no file of the folder has. */
async function freeName(songDir: string, safeName: string, others: ReadonlySet<string>) {
  const files = (await fs.promises.readdir(songDir)).map((file) => fileKey(songDir, file));
  let n = 2;
  while (hasAudioNamed(songDir, [...files, ...others], `${safeName} (${n})`)) n++;
  return `${safeName} (${n})`;
}

/**
 * Moves a downloaded recording into the song folder and resolves to its file name: `<name>.m4a`
 * in the place of the old recording, or a free name while another `.txt` uses that one. Call it
 * inside `inSongFolder`.
 */
export async function storeNewAudio(
  { songDir, safeName }: { songDir: string; safeName: string },
  downloaded: string,
): Promise<string> {
  const others = await audioOfOtherTxts(songDir, `${safeName}.txt`);
  const isShared = (name: string) => hasAudioNamed(songDir, others, name);
  const txt = await readSongTxt(path.join(songDir, `${safeName}.txt`)).catch(() => '');

  const earlier = earlierFreeName(txt, safeName);
  let name = safeName;
  if (earlier && !isShared(earlier)) name = earlier;
  else if (isShared(safeName)) name = await freeName(songDir, safeName, others);

  const audioFile = `${name}.m4a`;
  await fs.promises.rename(downloaded, path.join(songDir, audioFile));
  // replacing a song's recording used to overwrite this file; now it would stay behind
  if (!isShared(safeName)) {
    await fs.promises.rm(path.join(songDir, `${safeName}.mp3`), { force: true });
  }
  return audioFile;
}
