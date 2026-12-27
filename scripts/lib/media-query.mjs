/**
 * Raw `useMediaQuery(` ratchet (AGENTS.md §4): breakpoint questions go through the shared hooks in
 * `src/hooks/useBreakpoint.ts` (`useIsPhone`, `useIsDesktop`). Remaining one-off queries are
 * baselined per file in scripts/media-query-baselines.json and may only go down.
 * Pure string functions so they can be unit-tested; the ratchet wiring lives in check-architecture.mjs.
 */
import { blankComments } from './import-specifiers.mjs';

/** @returns {boolean} true for non-test `.ts`/`.tsx` files under src/ outside src/hooks/ */
export function isMediaQueryCheckedFile(relPath) {
  const p = relPath.replace(/\\/g, '/');
  if (!p.startsWith('src/') || !/\.tsx?$/.test(p)) return false;
  if (p.startsWith('src/hooks/')) return false;
  return !/\.(test|spec)\.[cm]?[jt]sx?$/.test(p);
}

/** Local names MUI's hook is imported under besides its own (`as x`, default import). */
const ALIAS_PATTERNS = [
  /\buseMediaQuery\s+as\s+([\w$]+)/g,
  /\bimport\s+([\w$]+)\s+from\s*['"]@mui\/(?:material|system)\/useMediaQuery['"]/g,
  /\bdefault\s+as\s+([\w$]+)\s*\}\s*from\s*['"]@mui\/(?:material|system)\/useMediaQuery['"]/g,
];

/**
 * @param {string} source
 * @returns {number} calls of `useMediaQuery` (also under another name) and `matchMedia` outside comments
 */
export function countRawMediaQueries(source) {
  const code = blankComments(source);
  const names = new Set(['useMediaQuery', 'matchMedia']);
  for (const pattern of ALIAS_PATTERNS) {
    for (const m of code.matchAll(pattern)) names.add(m[1]);
  }
  const call = new RegExp(`(?<![\\w$])(?:${[...names].join('|')})\\s*(?:\\?\\.)?\\(`, 'g');
  return (code.match(call) ?? []).length;
}
