/**
 * Layer rules of the architecture gate (rules 14 and 15 of scripts/check-architecture.mjs).
 * Pure functions, no file access: callers pass the repo-relative path and the source text.
 */
import path from 'node:path';
import { findImportSpecifiers } from './import-specifiers.mjs';

/** Pseudo layer of the app shell: files directly in `src/` (App.tsx, main.tsx, theme.ts, ...). */
export const ROOT_TARGET = '(root)';

/**
 * Rule 14: layer -> layers it must not import. Order: lib, hooks, types -> modules ->
 * components, context -> features -> games. No layer imports the app shell (`(root)`: files directly in src/).
 */
export const FORBIDDEN_LAYER_TARGETS = {
  lib: ['modules', 'components', 'context', 'features', ROOT_TARGET],
  hooks: ['modules', 'components', 'context', 'features', ROOT_TARGET],
  types: ['modules', 'components', 'context', 'features', ROOT_TARGET],
  modules: ['components', 'context', 'features', ROOT_TARGET],
  components: ['features', ROOT_TARGET],
  context: ['features', ROOT_TARGET],
  features: [ROOT_TARGET],
  games: [ROOT_TARGET],
};

/**
 * Files rule 14 allows as an import target from every layer: header integration hooks
 * (AGENTS.md §4 Header). Leaf files that import nothing but react and types.
 */
export const LAYER_ALLOWED_TARGETS = new Set([
  'src/context/headerLayoutContextCore',
  'src/context/titleContextCore',
]);

/** Files exempt from rule 14 by design (the catalogue lists the party feature's definition). */
export const LAYER_ALLOWED_FILES = new Set(['src/lib/catalog/entries.ts']);

/**
 * Rule 15: sub-entries of src/modules/<m>/ that outside code may import besides the module root
 * (`modules/<m>` or `modules/<m>/index`). Key: `<module>/<path>`, value: why the barrel is not used.
 */
export const DECLARED_SUB_ENTRIES = {
  'sync/roomKeys': 'dependency-free room key helpers; the barrel also loads the MQTT mailbox',
  'room-game/useRoomEvents':
    'React-only hook; the barrel instantiates the MQTT room transport at module scope',
  'room-game/useRoomReducer':
    'React-only hook; the barrel instantiates the MQTT room transport at module scope',
  'room-game/sealed': 'sealed (end-to-end encrypted) room peers and crypto',
  'sharing/useShareOrCopy': 'leaf hook; the barrel loads the QR-code dialogs',
  'sharing/ShareLinkBlock': 'leaf QR + copy components; the barrel loads the QR-code dialogs',
  'audio/latency': 'sub-package with its own index',
  'audio/synth': 'sub-package with its own index',
  'audio/exactSeek': 'sub-package with its own index',
  'party/logic/partyRoom':
    'room-code check only; the barrel also loads the party widgets (sharing, player-management, i18n)',
  'music-score/timing': 'pure timing maths; the barrel loads the score parsers (fflate)',
};

/** True for files the layer rules skip (tests). */
export function isLayerTestFile(file) {
  return /\.test\.tsx?$/.test(file);
}

/** Resolve an import specifier of `file` to a posix path relative to the repo root, or null for packages. */
export function resolveSrcSpecifier(file, specifier) {
  let resolved;
  if (specifier.startsWith('.')) {
    resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
  } else if (specifier.startsWith('@/')) {
    resolved = `src/${specifier.slice(2)}`;
  } else if (specifier.startsWith('src/')) {
    resolved = specifier;
  } else {
    return null;
  }
  return resolved.replace(/\/+$/, '').replace(/\.(?:tsx?|jsx?|mjs)$/, '');
}

/** First folder under src of a repo-relative posix path, or null. */
export function layerOf(file) {
  const m = /^src\/([^/]+)\//.exec(file);
  return m ? m[1] : null;
}

/** Module name when `p` lies inside src/modules/<m>/, else null. */
function moduleOf(p) {
  const m = /^src\/modules\/([^/]+)(?:\/|$)/.exec(p);
  return m ? m[1] : null;
}

/** True when an import of `target` (resolved, no extension) from outside module `mod` is allowed. */
export function isAllowedModuleImport(mod, target) {
  const rest = target.slice(`src/modules/${mod}`.length).replace(/^\//, '');
  if (rest === '' || rest === 'index') return true;
  const sub = `${mod}/${rest.replace(/\/index$/, '')}`;
  return Object.hasOwn(DECLARED_SUB_ENTRIES, sub);
}

/**
 * Violations of rules 14 (`layerDirection`) and 15 (`moduleDeepImports`) in one file.
 * @returns {{rule: 'layerDirection' | 'moduleDeepImports', line: number, snippet: string, target: string}[]}
 */
export function findLayerViolations(file, source) {
  if (isLayerTestFile(file)) return [];
  const layer = layerOf(file);
  const forbidden = FORBIDDEN_LAYER_TARGETS[layer] ?? [];
  const layerExempt = LAYER_ALLOWED_FILES.has(file);
  const ownModule = moduleOf(file);
  const found = [];
  const seen = new Set();
  const add = (rule, { line, snippet }, target) => {
    const key = `${rule}:${line}:${target}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ rule, line, snippet, target });
  };
  for (const imp of findImportSpecifiers(source)) {
    const target = resolveSrcSpecifier(file, imp.specifier);
    if (!target) continue;
    const targetLayer = /^src\/[^/]+$/.test(target) ? ROOT_TARGET : layerOf(`${target}/`);
    if (
      !layerExempt &&
      targetLayer &&
      forbidden.includes(targetLayer) &&
      !LAYER_ALLOWED_TARGETS.has(target)
    ) {
      add('layerDirection', imp, target);
    }
    const targetModule = moduleOf(target);
    if (
      targetModule &&
      targetModule !== ownModule &&
      !isAllowedModuleImport(targetModule, target)
    ) {
      add('moduleDeepImports', imp, target);
    }
  }
  return found;
}

/**
 * Baseline count check of rules 13-15. `entry` is the baseline entry of the file (undefined when
 * none); `count` is the number of accepted violating import statements (missing = unlimited, the
 * legacy file-level behaviour). Fewer hits than `count` pass (ratchet down is free).
 * @returns {{ok: boolean, message?: string}}
 */
export function checkBaselineCount(hits, entry) {
  if (!entry) return { ok: false, message: `${hits} import(s), not in baseline` };
  if (typeof entry.count === 'number' && hits > entry.count) {
    return { ok: false, message: `${hits} import(s), baseline allows ${entry.count}` };
  }
  return { ok: true };
}
