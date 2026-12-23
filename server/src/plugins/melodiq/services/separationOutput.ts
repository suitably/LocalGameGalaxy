import fs from 'node:fs';
import path from 'node:path';
import { audioStamp } from './songAudio';

/** The files audio-separator writes for a song (#1336) [ID: SERVER-MELODIQ-SEPARATION-OUTPUT] */

/** audio-separator cleans the audio's name for its output (`sanitize_filename`, read in 0.49.1). */
const cleanedName = (name: string): string =>
  name
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_. ]+|[_. ]+$/g, '');

/** True for `<audio name>_(<stem>…`, the name of an output file made from `audioFile`. */
export function isSeparationOutput(audioFile: string, file: string, stem = ''): boolean {
  const { name } = path.parse(audioFile);
  return [name, cleanedName(name)].some((base) =>
    file.normalize('NFC').startsWith(`${base}_(${stem}`.normalize('NFC')),
  );
}

/** The output files of `audioFile` in the folder, each with a stamp of its content. */
export async function readSeparationOutputs(
  songDir: string,
  audioFile: string,
): Promise<ReadonlyMap<string, string | null>> {
  const files = (await fs.promises.readdir(songDir)).filter((f) =>
    isSeparationOutput(audioFile, f),
  );
  const stamps = await Promise.all(files.map((f) => audioStamp(path.join(songDir, f))));
  return new Map(files.map((f, i) => [f, stamps[i]]));
}

/**
 * The stems a run wrote for `audioFile`: new or changed since `before`, because separating a song
 * again overwrites its stems. Stems of other songs in the folder never count.
 */
export async function findWrittenStems(
  songDir: string,
  audioFile: string,
  before: ReadonlyMap<string, string | null>,
): Promise<{ instrumental: string | undefined; vocals: string | undefined }> {
  const after = await readSeparationOutputs(songDir, audioFile);
  const written = [...after.keys()].filter(
    (f) => f.endsWith('.mp3') && after.get(f) !== before.get(f),
  );
  const stem = (name: string) => written.find((f) => isSeparationOutput(audioFile, f, `${name})`));
  return { instrumental: stem('Instrumental'), vocals: stem('Vocals') };
}
