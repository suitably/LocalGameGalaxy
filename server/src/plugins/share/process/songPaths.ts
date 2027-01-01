// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { extractYouTubeId } from '../../../plugins/melodiq/services/ultrastarTxt';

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

/** A web address, a YouTube reference or a plain name in the song's folder. */
const staysInFolder = (value: string): boolean =>
  /^https?:\/\//.test(value) ||
  !!extractYouTubeId(value) ||
  (!/[/\\]/.test(value) && value !== '..' && !/^[a-z]:/i.test(value));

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
