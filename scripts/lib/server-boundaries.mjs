/**
 * Boundary rule of the companion server (rule 19 of scripts/check-architecture.mjs, #2602).
 * Pure functions, no file access: callers pass the repo-relative path and the source text.
 *
 * - Code outside `server/src/plugins/` imports no plugin. Only the wiring does (SERVER_WIRING).
 * - A plugin imports another plugin only through that plugin's entry file `api.ts`. `index.ts` is
 *   no entry: it is the plugin itself with all its routes, for `pluginLoader.ts`.
 *
 * `import type` counts: a type taken from a plugin ties the core to it just the same.
 */
import path from 'node:path';
import { findImportSpecifiers } from './import-specifiers.mjs';

export const SERVER_SRC = 'server/src';

/** Files outside the plugins that put the server together and therefore know them. */
export const SERVER_WIRING = new Set(['server/src/core/app.ts', 'server/src/core/pluginLoader.ts']);

/** What other plugins may import: `server/src/plugins/<plugin>/api.ts`. */
const ENTRY = 'api';

const PLUGIN_RE = /^server\/src\/plugins\/([^/]+)(?:\/(.+))?$/;

export const isServerSource = (file) =>
  file.startsWith(`${SERVER_SRC}/`) && /\.ts$/.test(file) && !/\.(?:test|spec)\.ts$/.test(file);

/** Repo-relative path a relative specifier points to, without extension; null for packages. */
function resolveSpecifier(file, specifier) {
  if (!specifier.startsWith('.')) return null;
  return path.posix
    .join(path.posix.dirname(file), specifier)
    .replace(/\/+$/, '')
    .replace(/\.(?:ts|js)$/, '');
}

/**
 * Imports of `file` that cross a boundary of the server.
 * @returns {{line: number, snippet: string, target: string}[]} one entry per import
 */
export function findServerBoundaryViolations(file, source) {
  if (!isServerSource(file) || SERVER_WIRING.has(file)) return [];
  const own = PLUGIN_RE.exec(file)?.[1] ?? null;
  return findImportSpecifiers(source).flatMap(({ specifier, line, snippet }) => {
    const target = resolveSpecifier(file, specifier);
    const [, plugin, rest] = PLUGIN_RE.exec(target ?? '') ?? [];
    if (!plugin || plugin === own) return [];
    if (own && rest === ENTRY) return [];
    return [{ line, snippet, target }];
  });
}
