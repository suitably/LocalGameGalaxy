import { networkInterfaces } from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import sanitize from 'sanitize-filename';
import { serverConfig } from '../config';

export const getLocalIp = (): string => {
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    const netList = nets[name];
    if (netList) {
      for (const net of netList) {
        if (net.family === 'IPv4' && !net.internal) {
          return net.address;
        }
      }
    }
  }
  return 'localhost';
};

export const sanitizeFilename = (str: string): string => {
  return sanitize(str).replace(/\s+/g, ' ').trim();
};

export const generateId = (title: string, artist: string, relPath: string): string => {
  // Ensure forward slashes for consistency with Client
  const normalizedPath = relPath.replace(/\\/g, '/');
  const str = `${artist}-${title}-${normalizedPath}`;
  return Buffer.from(str, 'utf-8')
    .toString('base64')
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 32);
};

/** True when `target` is `dir` itself or lies below it (both absolute and normalised). */
const isInsideDir = (target: string, dir: string): boolean => {
  const rel = path.relative(dir, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
};

const realPathOrNull = (p: string): string | null => {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
};

/**
 * Returns the absolute path when it exists and lies inside one of `allowedDirs`, else `null`.
 * The check runs on the written path and on its real path, so a symlink inside a library that
 * points outside every library is refused; a library that is itself a symlinked directory
 * still works because the allowed directories are resolved the same way.
 */
export const resolveSecurePath = (
  userPath?: string | null,
  allowedDirs: string[] = serverConfig.directories,
): string | null => {
  if (!userPath) return null;
  const safePath = path.resolve(userPath);
  const dirs = allowedDirs.map((dir) => path.resolve(dir));
  if (!dirs.some((dir) => isInsideDir(safePath, dir))) return null;
  const realTarget = realPathOrNull(safePath);
  if (!realTarget) return null;
  const realDirs = dirs.map(realPathOrNull).filter((d): d is string => d !== null);
  return realDirs.some((dir) => isInsideDir(realTarget, dir)) ? safePath : null;
};
