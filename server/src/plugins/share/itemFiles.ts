import fs from 'node:fs';
import path from 'node:path';
import { songArchiveEntries } from '../melodiq/services/songArchive';
import type { LocalFile } from './kinds';

/** The files on disk an item consists of, as the plugins list them for a share. */

export const statFile = async (file: string, name: string): Promise<LocalFile | null> => {
  try {
    // lstat: a symbolic link is never followed out of the library
    const stat = await fs.promises.lstat(file);
    return stat.isFile() ? { name, path: file, size: stat.size, mtimeMs: stat.mtimeMs } : null;
  } catch {
    return null;
  }
};

/** Regular files below `dir` (no hidden files, no links), named relative to `dir`. */
export async function folderFiles(dir: string, prefix = ''): Promise<LocalFile[]> {
  const base = path.basename(dir);
  const entries = await songArchiveEntries(dir);
  return entries.map((e) => ({
    name: prefix + e.name.slice(base.length + 1),
    path: e.path,
    size: e.size,
    mtimeMs: e.mtime.getTime(),
  }));
}

/** Changes when the file does. */
export const versionKey = (file: LocalFile): string =>
  `${file.path}\0${file.size}\0${file.mtimeMs}`;
