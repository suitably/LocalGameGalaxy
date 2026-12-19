/**
 * Detection of `100vh` (AGENTS.md §4: use `100dvh`, mobile browser bars otherwise cover content).
 * Pure string function; the per-file ratchet wiring lives in check-architecture.mjs.
 */
import { stripComments } from './header-rules.mjs';

/**
 * @param {string} source
 * @returns {number} occurrences of `100vh` (not `100dvh`/`100svh`) outside comments
 */
export function count100vh(source) {
  return (stripComments(source).match(/(?<![\w.])100vh\b/g) ?? []).length;
}
