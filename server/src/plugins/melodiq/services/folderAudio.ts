import fs from 'node:fs';
import path from 'node:path';
import { readSongTxt } from './songTxtEncoding';
import { headerValue } from './ultrastarTxt';

/** Whose audio is whose when a folder holds several songs (#1310) [ID: SERVER-MELODIQ-FOLDER-AUDIO] */

const AUDIO_HEADERS = [
  'MP3',
  'AUDIO',
  'ORIGINAL',
  'ORIGINALAUDIO',
  'INSTRUMENTAL',
  'VOCALS',
] as const;
const MEDIA_HEADERS = [...AUDIO_HEADERS, 'VIDEO', 'COVER', 'BACKGROUND'] as const;

/** The audio files each `.txt` of a folder names, by the name of the `.txt`. */
export type FolderAudio = ReadonlyMap<string, ReadonlySet<string>>;

/** Compares names as Windows and macOS do, where a header finds a file written in another case. */
export const fileKey = (dir: string, name: string): string =>
  path.resolve(dir, name).normalize('NFC').toLowerCase();

const isTxt = (file: string): boolean => file.toLowerCase().endsWith('.txt');

/** The files one `.txt` names in `headers`: its audio, or all its media. */
async function readTxtFiles(
  dir: string,
  txt: string,
  headers: readonly string[] = AUDIO_HEADERS,
): Promise<ReadonlySet<string>> {
  const content = await readSongTxt(path.join(dir, txt)).catch(() => '');
  const named = headers.map((h) => headerValue(content.trimStart(), h)).filter(Boolean);
  return new Set(named.map((name) => fileKey(dir, name)));
}

/** True when a `.txt` of the folder names `file` as audio. */
export async function isAudioInFolder(dir: string, file: string): Promise<boolean> {
  const txtFiles = (await fs.promises.readdir(dir)).filter(isTxt);
  const named = await Promise.all(txtFiles.map((txt) => readTxtFiles(dir, txt)));
  return named.some((audio) => audio.has(fileKey(dir, file)));
}

/** The audio files (as `fileKey`) the other `.txt` files of the folder name, not `txtFile`. */
export async function audioOfOtherTxts(dir: string, txtFile: string): Promise<Set<string>> {
  const others = (await fs.promises.readdir(dir)).filter(
    (file) => isTxt(file) && fileKey(dir, file) !== fileKey(dir, txtFile),
  );
  const named = await Promise.all(others.map((txt) => readTxtFiles(dir, txt)));
  return new Set(named.flatMap((audio) => [...audio]));
}

/**
 * The files (as `fileKey`) that a new video or cover of the song of `txtFile` must not replace: all
 * media the other `.txt` files of the folder name, and the song's own audio.
 */
export async function protectedFiles(dir: string, txtFile: string): Promise<Set<string>> {
  const txtFiles = (await fs.promises.readdir(dir)).filter(isTxt);
  const named = await Promise.all(
    txtFiles.map((txt) => {
      const isOwn = fileKey(dir, txt) === fileKey(dir, txtFile);
      return readTxtFiles(dir, txt, isOwn ? AUDIO_HEADERS : MEDIA_HEADERS);
    }),
  );
  return new Set(named.flatMap((files) => [...files]));
}

/** Reads what the `.txt` files of a folder name, also those that are no valid song. */
export async function readFolderAudio(dir: string, dirFiles: string[]): Promise<FolderAudio> {
  const audio = new Map<string, ReadonlySet<string>>();
  const txtFiles = dirFiles.filter(isTxt);
  // a song alone in its folder shares it with nobody
  if (txtFiles.length < 2) return audio;
  for (const txt of txtFiles) audio.set(txt, await readTxtFiles(dir, txt));
  return audio;
}

/**
 * `dirFiles` without the audio of other songs: what another `.txt` names, unless that one names an
 * audio file of this song too (solo and duet of one recording share their stems).
 */
export function withoutAudioOfOthers(
  dir: string,
  dirFiles: string[],
  txtFile: string,
  folderAudio: FolderAudio,
): string[] {
  const own = folderAudio.get(txtFile) ?? new Set<string>();
  const ours = new Set(own);
  const others = new Set<string>();
  for (const named of folderAudio.values()) {
    const target = [...named].some((file) => own.has(file)) ? ours : others;
    for (const file of named) target.add(file);
  }
  return dirFiles.filter((file) => {
    const key = fileKey(dir, file);
    return ours.has(key) || !others.has(key);
  });
}

/**
 * True when `file` is now the audio of other songs of the folder only: a job that was queued for
 * the song of `txtFile` before a download gave it another recording must not use it (#1341).
 */
export async function isAudioOfOthers(
  dir: string,
  file: string,
  txtFile: string,
): Promise<boolean> {
  const dirFiles = await fs.promises.readdir(dir);
  const own = dirFiles.find((f) => fileKey(dir, f) === fileKey(dir, txtFile)) ?? txtFile;
  const folderAudio = await readFolderAudio(dir, dirFiles);
  return withoutAudioOfOthers(dir, [file], own, folderAudio).length === 0;
}
