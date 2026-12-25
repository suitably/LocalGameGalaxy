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

/**
 * @param {string} source
 * @returns {number} number of `useMediaQuery(` calls outside comments
 */
export function countRawMediaQueries(source) {
  return (blankComments(source).match(/\buseMediaQuery\s*\(/g) ?? []).length;
}
