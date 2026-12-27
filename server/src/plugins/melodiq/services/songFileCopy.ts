import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../../../utils/atomicWrite';
import { marksPathFor, uniqueFileName, type SongScoreFile } from '../../../utils/scoreFiles';
import { RECORDING_EXTENSIONS, type SongRecordingFile } from './songFolder';

/**
 * Copying scores (with their bar marks) and recordings into a song folder: the migration of the
 * old Notes library and moving a song's files into another song (#563) share it.
 */
const CHUNK = 1024 * 1024;

/** Byte-wise comparison in chunks, so large recordings are compared without loading them whole. */
async function sameBytes(a: string, b: string, size: number): Promise<boolean> {
  const [fa, fb] = await Promise.all([fs.promises.open(a, 'r'), fs.promises.open(b, 'r')]);
  try {
    const ba = Buffer.alloc(CHUNK);
    const bb = Buffer.alloc(CHUNK);
    for (let pos = 0; pos < size; pos += CHUNK) {
      const len = Math.min(CHUNK, size - pos);
      const [ra, rb] = await Promise.all([fa.read(ba, 0, len, pos), fb.read(bb, 0, len, pos)]);
      if (ra.bytesRead !== len || rb.bytesRead !== len) return false;
      if (!ba.subarray(0, len).equals(bb.subarray(0, len))) return false;
    }
    return true;
  } finally {
    await Promise.all([fa.close(), fb.close()]);
  }
}

/** True only when both files exist and hold the same bytes; any doubt counts as different. */
async function sameContent(a: string, b: string): Promise<boolean> {
  try {
    const [sa, sb] = await Promise.all([fs.promises.stat(a), fs.promises.stat(b)]);
    if (sa.size !== sb.size) return false;
    return await sameBytes(a, b, sa.size);
  } catch {
    return false;
  }
}

/** Copies a file into the folder; returns the name it has there (an identical file is reused). */
async function copyInto(source: string, folder: string, extensions: string[]): Promise<string> {
  const name = path.basename(source);
  if (await sameContent(source, path.join(folder, name))) return name;
  const target = uniqueFileName(folder, name, extensions);
  await fs.promises.copyFile(source, path.join(folder, target));
  return target;
}

/**
 * Marks follow their score; `audio` is renamed with its recording. When the song folder already
 * has marks for an identical score, the newer of the two wins.
 */
async function copyMarks(
  source: string,
  targetScorePath: string,
  renamed: Map<string, string>,
): Promise<void> {
  const target = marksPathFor(targetScorePath);
  try {
    const [s, t] = await Promise.all([
      fs.promises.stat(source),
      fs.promises.stat(target).catch(() => null),
    ]);
    if (t && t.mtimeMs >= s.mtimeMs) return;
  } catch {
    return;
  }
  const marks = JSON.parse(await fs.promises.readFile(source, 'utf-8')) as Record<string, unknown>;
  if (typeof marks.audio === 'string' && renamed.has(marks.audio)) {
    marks.audio = renamed.get(marks.audio);
  }
  await writeFileAtomic(target, JSON.stringify(marks));
}

/**
 * Copies recordings, then scores with their marks into `folder`; name clashes get `name (2)`.
 * Returns the name each score has in the folder (by its old file name).
 */
export async function copySongFiles(
  scores: SongScoreFile[],
  recordings: SongRecordingFile[],
  folder: string,
): Promise<Map<string, string>> {
  const renamed = new Map<string, string>();
  for (const rec of recordings) {
    renamed.set(rec.file, await copyInto(rec.path, folder, RECORDING_EXTENSIONS));
  }
  const scoreNames = new Map<string, string>();
  for (const score of scores) {
    const name = await copyInto(score.path, folder, [path.extname(score.file).toLowerCase()]);
    if (score.marksPath) await copyMarks(score.marksPath, path.join(folder, name), renamed);
    scoreNames.set(score.file, name);
  }
  return scoreNames;
}
