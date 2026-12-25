/**
 * Exit code of scripts/check-architecture.mjs [ID: SCRIPT-ARCH-CRITICAL]
 *
 * Every rule collects its hits in one `violations` object, and every list in it fails the gate
 * unless its key is in ADVISORY_RULES. A new rule therefore cannot be reported and then pass.
 */

/** Keys that only warn. `largeComponents` is enforced by check:budget. */
export const ADVISORY_RULES = new Set(['largeComponents']);

const DETAILS = {
  crossGameImports: (v) => `${v.currentGame} -> ${v.targetGame}`,
  rawStorage: (v) => v.snippet,
  nativeDialogs: (v) => v.snippet,
  appBarInGames: () => 'use GlobalHeader via usePageTitle / useHeaderLayout, not AppBar',
  headerHiddenCalls: (v) =>
    `line ${v.line}: setHeaderHidden( is reserved for Melodiq Notes immersive mode`,
  gameLists: (v) => `line ${v.line}: hand-kept game list`,
  importCycles: (v) => `${v.files.length} files import each other: ${v.chain.join(' -> ')}`,
  trackedServerMedia: () => 'tracked server media',
};

/**
 * @param {Record<string, unknown[]>} violations hits per rule key; a hit is a file path or has `file` / `files`
 * @returns {{type: string, file: string, detail: string}[]} the hits that fail the gate
 */
export function criticalViolations(violations) {
  return Object.entries(violations)
    .filter(([type]) => !ADVISORY_RULES.has(type))
    .flatMap(([type, hits]) =>
      hits.map((v) => ({
        type,
        file: typeof v === 'string' ? v : (v.file ?? v.files[0]),
        detail: DETAILS[type]?.(v) ?? `line ${v.line}: ${v.snippet}`,
      })),
    );
}
