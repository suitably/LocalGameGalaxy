import fs from 'node:fs';
import path from 'node:path';

/**
 * A folder named in a request body as an absolute path. A relative path would point elsewhere after
 * a start from another folder, and a file breaks every scan and download, so neither is stored.
 */
export async function existingFolder(
  raw: unknown,
): Promise<{ path: string; error?: undefined } | { error: string }> {
  const written = typeof raw === 'string' ? raw.trim() : '';
  if (!written) return { error: 'Path is required' };
  const resolved = path.resolve(written);
  try {
    const stat = await fs.promises.stat(resolved);
    return stat.isDirectory() ? { path: resolved } : { error: 'Specified path is not a directory' };
  } catch {
    return { error: 'Directory does not exist or is not accessible' };
  }
}
