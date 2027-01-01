import path from 'node:path';

/**
 * Where a file a `.txt` names lies, or null when that is outside the song's folder: a header is
 * text from whoever wrote the file and must not reach any other file, nor a network share.
 */
export function insideFolder(dir: string, name: string): string | null {
  const resolved = path.resolve(dir, name);
  const relative = path.relative(dir, resolved);
  const outside =
    !relative ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative);
  return outside ? null : resolved;
}
