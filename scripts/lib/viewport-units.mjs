/**
 * Detection of `vh` sizes (AGENTS.md §4: use `dvh`, mobile browser bars otherwise cover content).
 * Pure string function; the per-file ratchet wiring lives in check-architecture.mjs.
 */
import { blankComments } from './import-specifiers.mjs';

/**
 * @param {string} source
 * @returns {number} occurrences of a number with the unit `vh` (not `dvh`/`svh`/`lvh`) outside comments
 */
export function countVhUnits(source) {
  return (blankComments(source).match(/(?<![\w.])(?:\d+(?:\.\d+)?|\.\d+)vh\b/g) ?? []).length;
}
