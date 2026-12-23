import fs from 'node:fs';
import path from 'node:path';
import { fileKey, readFolderAudio } from './folderAudio';
import { isStemFile, namedAudio } from './songAudio';
import { headerValue } from './ultrastarTxt';

/** The stems of a recording that a download replaced (#1322) [ID: SERVER-MELODIQ-REPLACED-STEMS] */

/**
 * The files that surely are stems of the song's old recording and that no other song uses: named in
 * its `.txt`, or named after the recording as audio-separator does (`<recording>_(Vocals)…`).
 */
async function ownStems(songDir: string, safeName: string, txt: string): Promise<string[]> {
  const key = (name: string) => fileKey(songDir, name);
  const files = await fs.promises.readdir(songDir);
  const txtFile = `${safeName}.txt`;
  const others = new Set<string>();
  for (const [file, named] of await readFolderAudio(songDir, files)) {
    if (key(file) !== key(txtFile)) for (const audio of named) others.add(audio);
  }

  const recordings = [
    namedAudio(txt),
    headerValue(txt, 'ORIGINAL'),
    headerValue(txt, 'ORIGINALAUDIO'),
  ].filter(Boolean);
  const stems = [headerValue(txt, 'VOCALS'), headerValue(txt, 'INSTRUMENTAL')].filter(Boolean);
  // the download wrote or removed these: a song that names one has lost the old recording too
  const replaced = new Set([key(`${safeName}.m4a`), key(`${safeName}.mp3`)]);
  // as in the scanner, a song that shares an audio file (solo and duet) shares the stems
  const shares = (name: string) => others.has(key(name)) && !replaced.has(key(name));
  if ([...recordings, ...stems].some(shares)) return [];

  const named = new Set(stems.map(key));
  const prefixes = recordings.map((name) => `${path.parse(name).name}_(`);
  return files.filter(
    (file) =>
      isStemFile(file) &&
      !replaced.has(key(file)) &&
      !others.has(key(file)) &&
      (named.has(key(file)) || prefixes.some((prefix) => file.startsWith(prefix))),
  );
}

/**
 * Deletes the stems of the recording the song had (`txt` is its text before the change) and returns
 * the headers that make it play the new one. Stems that stay, because another song uses them or
 * nobody knows whose they are, would be found again by name: an empty header says it has none.
 */
export async function dropReplacedStems(
  songDir: string,
  safeName: string,
  txt: string,
): Promise<Record<string, string | null>> {
  for (const file of await ownStems(songDir, safeName, txt)) {
    await fs.promises.rm(path.join(songDir, file), { force: true }).catch((e: unknown) => {
      console.warn(`[Download] Could not delete ${file}:`, e instanceof Error ? e.message : e);
    });
  }
  const stemsStay = (await fs.promises.readdir(songDir)).some(
    (file) => isStemFile(file) && file !== `${safeName}.m4a`,
  );
  const none = stemsStay ? '' : null;
  return { VOCALS: none, INSTRUMENTAL: none, ORIGINAL: null, ORIGINALAUDIO: null };
}
