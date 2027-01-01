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
 * UI primitives of src/components/common that every layer may import (#1046). Rule 14 keeps them
 * leaf files: they import only react, MUI, react-i18next, src/lib and each other.
 */
export const LEAF_UI_PRIMITIVES = new Set([
  'src/components/common/ConfirmDialog',
  'src/components/common/DialogTitleBar',
  'src/components/common/EmptyState',
  'src/components/common/LoadingState',
]);

/**
 * Files rule 14 allows as an import target from every layer: the UI primitives above and the
 * header integration hooks (AGENTS.md §4 Header; leaf files of react and types).
 */
export const LAYER_ALLOWED_TARGETS = new Set([
  'src/context/headerLayoutContextCore',
  'src/context/titleContextCore',
  ...LEAF_UI_PRIMITIVES,
]);

/** Packages a UI primitive may import. */
const LEAF_PACKAGES = /^(?:react|react-i18next|@mui\/.+)$/;

/** True when a UI primitive may import `specifier`, resolved to `target` (null for packages). */
function isLeafImport(specifier, target) {
  if (!target) return LEAF_PACKAGES.test(specifier);
  return target.startsWith('src/lib/') || LEAF_UI_PRIMITIVES.has(target);
}

/** Files exempt from rule 14 by design (the catalogue lists the party feature's definition). */
export const LAYER_ALLOWED_FILES = new Set(['src/lib/catalog/entries.ts']);

/**
 * Rule 15: sub-entries of src/modules/<m>/ that outside code may import besides the module root
 * (`modules/<m>` or `modules/<m>/index`). Key: `<module>/<path>`, value: why the barrel is not used.
 */
export const DECLARED_SUB_ENTRIES = {
  'sync/roomKeys': 'dependency-free room key helpers; the barrel also loads the MQTT mailbox',
  'sync/useRoomKey': 'hook around the room key helpers; the barrel also loads the MQTT mailbox',
  'sync/useMultiChannelSync': 'BroadcastChannel hook, on the app start path; the barrel loads mqtt',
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
  const leaf = LEAF_UI_PRIMITIVES.has(file.replace(/\.tsx?$/, ''));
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
    if (leaf && !isLeafImport(imp.specifier, target)) {
      add('layerDirection', imp, target ?? imp.specifier);
    }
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
