import fs from 'node:fs';
import { readSongTxt } from '../../melodiq/api';

/** The headers of a karaoke `.txt` that name a file, as the scanner (`scanner.ts`) reads them. */
const FILE_HEADERS = [
  'MP3',
  'AUDIO',
  'INSTRUMENTAL',
  'VOCALS',
  'ORIGINAL',
  'ORIGINALAUDIO',
  'VIDEO',
  'COVER',
  'BACKGROUND',
];

/** A YouTube link written without its scheme: the one name with slashes that is none of a file. */
const YOUTUBE_LINK = /^((www|m)\.)?(youtube(-nocookie)?\.com|youtu\.be)\//i;

/**
 * A plain name in the song's folder or a web address. Nothing with a way out of the folder counts,
 * also when it looks like an address: the scanner may still read it as a path.
 */
const staysInFolder = (value: string): boolean => {
  if (value.includes('\\') || value.split('/').includes('..')) return false;
  // absolute, a UNC path, a drive
  if (value.startsWith('/') || /^[a-z]:/i.test(value)) return false;
  return /^https?:\/\//i.test(value) || !value.includes('/') || YOUTUBE_LINK.test(value);
};

/**
 * Whether every file this `.txt` names lies in its own folder. The scanner resolves a header as a
 * path, so a `.txt` from another host could otherwise make any file here part of its song.
 */
export function namesOnlyOwnFiles(txt: string): boolean {
  return txt
    .replace(/^\uFEFF/, '')
    .split('\n')
    .every((line) => {
      const match = /^#([^:]*):(.*)$/.exec(line.trim());
      if (!match || !FILE_HEADERS.includes(match[1].trim().toUpperCase())) return true;
      const value = match[2].trim().replace(/^["']|["']$/g, '');
      return !value || staysInFolder(value);
    });
}

/** A larger karaoke `.txt` is none. */
const MAX_TXT_BYTES = 2 * 1024 * 1024;

/** `namesOnlyOwnFiles` of a file on disk, before it is given its place. */
export async function fileNamesOnlyOwnFiles(file: string): Promise<boolean> {
  if ((await fs.promises.stat(file)).size > MAX_TXT_BYTES) return false;
  return namesOnlyOwnFiles(await readSongTxt(file));
}
