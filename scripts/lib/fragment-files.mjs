/** Reads the fragment folders, for scripts/changelog.mjs and the web build (`vite.config.ts`). */
import fs from 'node:fs';
import path from 'node:path';
import { IGNORED_FILES, parseFragmentName } from './changelog.mjs';

function listDir(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => !IGNORED_FILES.has(name) && fs.statSync(path.join(dir, name)).isFile())
    .sort();
}

const readDir = (dir) =>
  listDir(dir).map((name) => ({
    name,
    file: path.join(dir, name),
    content: fs.readFileSync(path.join(dir, name), 'utf8'),
  }));

/** `changelog.d/`, sorted by name. @param {string} root */
export const readFragments = (root) =>
  readDir(path.join(root, 'changelog.d')).map((f) => ({
    ...f,
    type: parseFragmentName(f.name)?.type,
  }));

/** `docs/log.d/`, sorted by name. @param {string} root */
export const readLogFragments = (root) => readDir(path.join(root, 'docs', 'log.d'));
