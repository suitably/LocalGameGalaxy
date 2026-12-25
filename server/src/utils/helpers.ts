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

/** True when `target` is `dir` itself or lies below it (both absolute and normalised). */
export const isInsideDir = (target: string, dir: string): boolean => {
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

/** Broken links count, and so does what cannot be read (bad mount, too long name): it is refused then. */
const mayExist = (target: string): boolean => {
  try {
    return fs.lstatSync(target, { throwIfNoEntry: false }) !== undefined;
  } catch {
    return true;
  }
};

/** `target`, or its closest parent when it does not exist. */
const closestExisting = (target: string): string => {
  const parent = path.dirname(target);
  return parent === target || mayExist(target) ? target : closestExisting(parent);
};

/**
 * Like `resolveSecurePath` for a file or folder that may be created: what exists of the path must
 * lie in one of `allowedDirs`. An allowed directory that does not exist yet is accepted.
 */
export const resolveSecureTarget = (target: string, allowedDirs: string[]): string | null => {
  const safePath = path.resolve(target);
  const dir = allowedDirs.map((d) => path.resolve(d)).find((d) => isInsideDir(safePath, d));
  if (!dir) return null;
  const existing = closestExisting(safePath);
  if (!isInsideDir(existing, dir)) return safePath; // `dir` itself is missing
  return resolveSecurePath(existing, allowedDirs) ? safePath : null;
};

/** A whole number from a query string within `min` and `max`; `fallback` when it is none. */
export const clampInt = (
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number => {
  const parsed = parseInt(raw ?? '', 10);
  return Number.isNaN(parsed) ? fallback : Math.min(Math.max(parsed, min), max);
};
