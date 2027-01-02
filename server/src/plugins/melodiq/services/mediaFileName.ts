import fs from 'node:fs';
import path from 'node:path';
import { fileKey, protectedFiles } from './folderAudio';
import { readSongTxt } from './songTxtEncoding';
import { headerValue } from './ultrastarTxt';

/**
 * Under which name a new video or cover of a song is stored. Another `.txt` of the folder (a duet)
 * can name the old one: that song keeps its file (#1351) [ID: SERVER-MELODIQ-MEDIA-FILE-NAME]
 */

/** True for `<base> (2)`, `<base> (3)` …: a name given because `<base>` was in use. */
export const isNumberedName = (name: string, base: string): boolean =>
  name.startsWith(base) && /^ \(\d+\)$/.test(name.slice(base.length));

/**
 * `<base><ext>`, or while another song uses that file the first `<base> (2)<ext>`, `(3)` … that no
 * file has. A numbered file that `header` of the song's `.txt` names already is replaced. Call it
 * inside `inSongFolder`, and create the file there too.
 */
export async function newMediaFileName(
  { songDir, safeName }: { songDir: string; safeName: string },
  { base, ext, header }: { base: string; ext: string; header: 'VIDEO' | 'COVER' },
): Promise<string> {
  const txtFile = `${safeName}.txt`;
  const inUse = await protectedFiles(songDir, txtFile);
  const isFree = (name: string) => !inUse.has(fileKey(songDir, name));

  const txt = await readSongTxt(path.join(songDir, txtFile)).catch(() => '');
  const current = headerValue(txt, header);
  const isEarlier = current.endsWith(ext) && isNumberedName(current.slice(0, -ext.length), base);
  if (isEarlier && isFree(current)) return current;
  if (isFree(`${base}${ext}`)) return `${base}${ext}`;

  for (const file of await fs.promises.readdir(songDir)) inUse.add(fileKey(songDir, file));
  let n = 2;
  while (!isFree(`${base} (${n})${ext}`)) n++;
  return `${base} (${n})${ext}`;
}
