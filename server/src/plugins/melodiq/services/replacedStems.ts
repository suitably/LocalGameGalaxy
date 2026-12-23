import fs from 'node:fs';
import path from 'node:path';
import { audioOfOtherTxts, fileKey } from './folderAudio';
import { isStemFile, namedAudio } from './songAudio';
import { headerValue } from './ultrastarTxt';

/** The stems of a recording that a download replaced (#1322) [ID: SERVER-MELODIQ-REPLACED-STEMS] */

/**
 * The files that surely are stems of the song's old recording and that no other song uses: named in
 * its `.txt`, or named after the recording as audio-separator does (`<recording>_(Vocals)…`).
 */
async function ownStems(
  songDir: string,
  safeName: string,
  txt: string,
  newAudio: string,
): Promise<string[]> {
  const key = (name: string) => fileKey(songDir, name);
  const files = await fs.promises.readdir(songDir);
  const others = await audioOfOtherTxts(songDir, `${safeName}.txt`);

  const recordings = [
    namedAudio(txt),
    headerValue(txt, 'ORIGINAL'),
    headerValue(txt, 'ORIGINALAUDIO'),
  ].filter(Boolean);
  const stems = [headerValue(txt, 'VOCALS'), headerValue(txt, 'INSTRUMENTAL')].filter(Boolean);
  // as in the scanner, a song that shares an audio file (solo and duet) shares the stems
  if ([...recordings, ...stems].some((name) => others.has(key(name)))) return [];

  const named = new Set(stems.map(key));
  const prefixes = recordings.map((name) => `${path.parse(name).name}_(`);
  return files.filter(
    (file) =>
      isStemFile(file) &&
      key(file) !== key(newAudio) &&
      !others.has(key(file)) &&
      (named.has(key(file)) || prefixes.some((prefix) => file.startsWith(prefix))),
  );
}

/**
 * Deletes the stems of the recording the song had (`txt` is its text before the change) and returns
 * the headers that make it play the new one, the file `newAudio`. Stems that stay, because another
 * song uses them or nobody knows whose they are, would be found again by name: an empty header says
 * it has none.
 */
export async function dropReplacedStems(
  songDir: string,
  safeName: string,
  txt: string,
  newAudio: string,
): Promise<Record<string, string | null>> {
  for (const file of await ownStems(songDir, safeName, txt, newAudio)) {
    await fs.promises.rm(path.join(songDir, file), { force: true }).catch((e: unknown) => {
      console.warn(`[Download] Could not delete ${file}:`, e instanceof Error ? e.message : e);
    });
  }
  const stemsStay = (await fs.promises.readdir(songDir)).some(
    (file) => isStemFile(file) && file !== newAudio,
  );
  const none = stemsStay ? '' : null;
  return { VOCALS: none, INSTRUMENTAL: none, ORIGINAL: null, ORIGINALAUDIO: null };
}
