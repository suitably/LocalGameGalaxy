import fs from 'node:fs';
import path from 'node:path';
import { insideFolder } from './insideFolder';
import { readSongTxt } from './songTxtEncoding';
import { extractYouTubeId, headerValue } from './ultrastarTxt';

/** The song's own audio files in its folder [ID: SERVER-MELODIQ-SONG-AUDIO] */

const AUDIO_FILE = /\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i;
const STEM_FILE = /vocals|instrumental/i;

/** An audio file that counts as a stem by its name. */
export const isStemFile = (file: string): boolean => AUDIO_FILE.test(file) && STEM_FILE.test(file);

/** The audio a `.txt` names. A download changes it when the old recording had another file name. */
export const namedAudio = (txt: string | null): string =>
  headerValue(txt, 'MP3') || headerValue(txt, 'AUDIO');

/** `namedAudio` of a `.txt` on the disk; null when there is none. */
export const readNamedAudio = async (txtPath: string | null): Promise<string | null> =>
  txtPath && fs.existsSync(txtPath) ? namedAudio(await readSongTxt(txtPath)) : null;

/**
 * Value for `#MP3` when a download keeps the song's audio: what the `.txt` names now, as long as it
 * exists or is a link (URL or YouTube id, as in the scanner). Else the file `requested` by the client, the audio the other headers name, or the audio
 * file in the folder (named like the song, or the only one). Null when none is found.
 */
export function keptAudioFile(
  songDir: string,
  safeName: string,
  txt: string | null,
  requested: string | null,
): string | null {
  const named = namedAudio(txt);
  if (/^https?:\/\//i.test(named) || extractYouTubeId(named)) return named;
  const exists = (name: string) =>
    insideFolder(songDir, name) !== null &&
    fs.statSync(path.resolve(songDir, name), { throwIfNoEntry: false })?.isFile() === true;
  const known = [
    named,
    path.basename(requested ?? ''),
    headerValue(txt, 'INSTRUMENTAL'),
    headerValue(txt, 'ORIGINAL') || headerValue(txt, 'ORIGINALAUDIO'),
  ].find(exists);
  if (known) return known;
  const files = fs.readdirSync(songDir).filter((f) => AUDIO_FILE.test(f) && !STEM_FILE.test(f));
  return (
    files.find((f) => path.parse(f).name === safeName) ?? (files.length === 1 ? files[0] : null)
  );
}

/** Identifies the content of an audio file, to notice that a download replaced it meanwhile. */
export async function audioStamp(audioPath: string): Promise<string | null> {
  const stat = await fs.promises.stat(audioPath).catch(() => null);
  return stat && `${stat.ino}:${stat.size}:${stat.mtimeMs}`;
}
