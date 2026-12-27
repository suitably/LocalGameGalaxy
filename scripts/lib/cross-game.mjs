/**
 * Rule 1 of scripts/check-architecture.mjs: no game imports another game [ID: SCRIPT-ARCH-CROSS-GAME]
 *
 * Specifiers come from findImportSpecifiers (static, side-effect, dynamic and multi-line imports,
 * re-exports); `require()` is left to ESLint (`no-require-imports`). Pure, no file access.
 */
import path from 'node:path';
import { findImportSpecifiers } from './import-specifiers.mjs';

/**
 * @param {string} posixPath repo-relative path of the importing file
 * @param {string} specifier
 * @returns {string | null} the folder under src/games the specifier points into, or null
 */
function targetGame(posixPath, specifier) {
  let target;
  if (specifier.startsWith('.')) {
    target = path.posix.join(path.posix.dirname(posixPath), specifier);
  } else {
    target = specifier.replace(/^@\//, 'src/');
  }
  return /^src\/games\/([^/]+)/.exec(target)?.[1] ?? null;
}

/**
 * @param {string} posixPath repo-relative path, e.g. src/games/wordle/logic/a.ts
 * @param {string} content
 * @param {Iterable<string>} games folder names under src/games
 */
export function findCrossGameImports(posixPath, content, games) {
  const currentGame = /^src\/games\/([^/]+)\//.exec(posixPath)?.[1];
  if (!currentGame) return [];
  const known = new Set(games);
  return findImportSpecifiers(content).flatMap(({ specifier, line, snippet }) => {
    const other = targetGame(posixPath, specifier);
    if (!other || other === currentGame || !known.has(other)) return [];
    return [{ line, snippet, currentGame, targetGame: other }];
  });
}
