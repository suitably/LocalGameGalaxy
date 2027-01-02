import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../../../core/types';
import { hashFile } from '../hash';
import { recordingOf } from '../pullMerge';
import { readSongTxt } from '../../melodiq/api';

/** The full recording of a song with a `.txt`, when it is a file in the song's folder. */
export async function localRecording(
  song: Song,
): Promise<{ name: string; path: string; size: number; mtimeMs: number } | null> {
  if (!song.txtPath) return null;
  const txt = await readSongTxt(song.txtPath).catch(() => null);
  const name = txt === null ? '' : recordingOf(txt);
  // a path or a link is not a file of this song
  if (!name || name !== path.basename(name)) return null;
  const file = path.join(song.folder, name);
  const stat = await fs.promises.lstat(file).catch(() => null);
  return stat?.isFile() ? { name, path: file, size: stat.size, mtimeMs: stat.mtimeMs } : null;
}

const hashes = new Map<string, string>();

async function cachedHash(file: { path: string; size: number; mtimeMs: number }): Promise<string> {
  const key = `${file.path}\0${file.size}\0${file.mtimeMs}`;
  const known = hashes.get(key);
  if (known) return known;
  const digest = await hashFile(file.path);
  hashes.set(key, digest);
  return digest;
}

/** The songs whose recording has exactly this content; only files of that size are read. */
export async function songsWithRecording(
  songs: Song[],
  wanted: { size: number; sha256: string },
): Promise<Song[]> {
  const found: Song[] = [];
  for (const song of songs) {
    const file = await localRecording(song);
    if (file?.size === wanted.size && (await cachedHash(file)) === wanted.sha256) found.push(song);
  }
  return found;
}

/** The stem file names of a song that has both, each in its folder. */
export function stemsOf(song: Song): { vocals: string; instrumental: string } | null {
  const inFolder = (file: string | null | undefined): string | null =>
    file && path.dirname(path.resolve(file)) === path.resolve(song.folder) && fs.existsSync(file)
      ? path.basename(file)
      : null;
  const vocals = inFolder(song.vocalsAudio);
  const instrumental = inFolder(song.instrumentalAudio);
  return vocals && instrumental ? { vocals, instrumental } : null;
}
