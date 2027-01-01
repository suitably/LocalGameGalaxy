#!/usr/bin/env node

/**
 * Architecture & Boundary Gatekeeper [ID: SCRIPT-ARCH-CHECK]
 *
 * Enforces SOLID boundaries, modularity rules, and web best practices
 * defined in AGENTS.md.
 *
 * Rules checked:
 * 1. [CRITICAL] No Cross-Game Imports (src/games/<A> importing from src/games/<B>)
 * 2. [CRITICAL] No raw localStorage/sessionStorage outside src/lib/storage.ts
 * 3. [CRITICAL] No native window.confirm, window.prompt, window.alert
 * 4. [WARNING] Component line budget (max 250 lines per .tsx file, same limit as check:budget, which enforces it)
 * 5. [CRITICAL] Tracked server media (server/music/)
 * 6. [CRITICAL] Hard-coded colours (hex, non-black rgb/rgba) in src .tsx files: per-file count ratchet in
 *    scripts/hardcoded-color-baselines.json (a file may only go down; --diff checks changed files only)
 * 7. [CRITICAL] No second top bar: MUI AppBar must not be imported under src/games (GlobalHeader only)
 * 8. [CRITICAL] setHeaderHidden named only in the allowlist of scripts/lib/header-rules.mjs
 * 9. [CRITICAL] Back-icon ratchet (ArrowBack*, ChevronLeft*, KeyboardBackspace* imports) in src/games and
 *    src/components: per-file count in scripts/back-icon-baselines.json, may only go down
 * 10. [CRITICAL] IconButton without aria-label/title/Tooltip: any occurrence fails
 *    Raw useMediaQuery( (also renamed) and matchMedia( calls outside src/hooks: per-file ratchet in scripts/media-query-baselines.json
 * 11. [CRITICAL] No hand-kept game lists outside the catalogue (ADR-0011, scripts/lib/game-lists.mjs)
 * 12. [CRITICAL] No import cycles: strongly connected components of the value-import graph of src
 *    (relative and @/ imports; `import type`, dynamic import() and tests skipped; scripts/lib/import-cycles.mjs).
 *    Always scans all of src, also with --diff, since a cycle runs through unchanged files.
 *    The same for server/src, as a graph of its own.
 * 13. [CRITICAL] Shared layers must not import from src/games (any file outside src/games; tests skipped).
 *    Allowed by design: SHARED_TO_GAMES_ALLOWED below (the catalogue, ADR-0011).
 * 14. [CRITICAL] Layer direction (first folder under src): lib/hooks/types must not import
 *    modules/components/context/features; modules not components/context/features; components and
 *    context not features. `import type` counts, tests skipped, src/lib/catalog/entries.ts exempt
 *    (scripts/lib/layer-rules.mjs).
 * 15. [CRITICAL] Module deep imports: code outside src/modules/<m>/ imports the module root or a
 *    declared sub-entry only (DECLARED_SUB_ENTRIES in scripts/lib/layer-rules.mjs).
 *
 * Usage:
 *   node scripts/check-architecture.mjs           # Full audit with summary; exits 1 on any violation
 *   node scripts/check-architecture.mjs --diff    # Checks only files changed vs git HEAD
 *   node scripts/check-architecture.mjs --update-colors  # Lower colour baselines (never raises them)
 *   node scripts/check-architecture.mjs --init-colors    # Write colour baselines from the current tree
 *   node scripts/check-architecture.mjs --update-ratchets # Lower back-icon / IconButton baselines (never raises them)
 *   node scripts/check-architecture.mjs --init-ratchets   # Write those baselines from the current tree
 * 16. [CRITICAL] a `vh` size in src .ts/.tsx: any occurrence fails (use dvh)
 * 17. [CRITICAL] a Button / ToggleButton with a borderRadius of its own in src .tsx: any occurrence fails, except the keypad keys named (scripts/lib/button-shape.mjs)
 * 18. [CRITICAL] a dropdown without a name (Select or InputLabel not connected) in src .tsx: any occurrence fails (scripts/lib/select-names.mjs)
 * 19. [CRITICAL] Companion server boundaries (server/src): code outside plugins/ imports no plugin (except
 *    core/app.ts and core/pluginLoader.ts), a plugin imports another one only through its api.ts; `import type`
 *    counts. Per-file count ratchet in scripts/server-boundary-baselines.json (scripts/lib/server-boundaries.mjs).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getChangedFiles as getRepoChangedFiles } from './lib/changed-files.mjs';
import {
  BUTTON_RADIUS_EXCEPTIONS,
  findReshapedButtons,
  isButtonShapeCheckedFile,
} from './lib/button-shape.mjs';
import { countHardcodedColors, isColorCheckedFile } from './lib/hardcoded-colors.mjs';
import {
  countAppBarImports,
  countBackIconImports,
  findSetHeaderHiddenUses,
  findUnlabeledIconButtons,
  isAppBarCheckedFile,
  isBackIconCheckedFile,
  isSetHeaderHiddenAllowed,
} from './lib/header-rules.mjs';
import { countRawMediaQueries, isMediaQueryCheckedFile } from './lib/media-query.mjs';
import { compareToBaseline, lowerBaseline, sortCounts } from './lib/lint-budget.mjs';
import { findUnnamedSelects, isSelectNameCheckedFile } from './lib/select-names.mjs';
import { countVhUnits } from './lib/viewport-units.mjs';
import { catalogIds, findGameLists, isGameListCheckedFile } from './lib/game-lists.mjs';
import { findLayerViolations } from './lib/layer-rules.mjs';
import { findImportSpecifiers } from './lib/import-specifiers.mjs';
import { findCrossGameImports } from './lib/cross-game.mjs';
import { findRawStorage, isStorageCheckedFile } from './lib/raw-storage.mjs';
import { criticalViolations } from './lib/critical-violations.mjs';
import { buildImportGraph, cyclePath, findCycles } from './lib/import-cycles.mjs';
import {
  findServerBoundaryViolations,
  isServerSource,
  SERVER_SRC,
} from './lib/server-boundaries.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const GAMES_DIR = path.join(SRC_DIR, 'games');
const SERVER_DIR = path.join(ROOT_DIR, SERVER_SRC);
const COLOR_BASELINE_FILE = path.join(__dirname, 'hardcoded-color-baselines.json');
const BACK_ICON_BASELINE_FILE = path.join(__dirname, 'back-icon-baselines.json');
const MEDIA_QUERY_BASELINE_FILE = path.join(__dirname, 'media-query-baselines.json');
const SERVER_BOUNDARY_BASELINE_FILE = path.join(__dirname, 'server-boundary-baselines.json');

/** Same limit as MAX_LINES in check-component-budget.js. */
const COMPONENT_MAX_LINES = 250;
const isDiff = process.argv.includes('--diff');
const colorMode = process.argv.includes('--init-colors')
  ? 'init'
  : process.argv.includes('--update-colors')
    ? 'update'
    : 'check';
const ratchetMode = process.argv.includes('--init-ratchets')
  ? 'init'
  : process.argv.includes('--update-ratchets')
    ? 'update'
    : 'check';

// ANSI Colors
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const GREEN = '\x1b[32m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const RESET = '\x1b[0m';

/**
 * Get all games subdirectories
 */
function getGameDirectories() {
  if (!fs.existsSync(GAMES_DIR)) return [];
  return fs
    .readdirSync(GAMES_DIR, { withFileTypes: true })
    .filter((dirent) => dirent.isDirectory())
    .map((dirent) => dirent.name);
}

/**
 * Recursively get all source files
 */
function getSourceFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist' && entry.name !== 'dev-dist') {
        getSourceFiles(fullPath, fileList);
      }
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

/** Repo-relative path with forward slashes. */
function posixPathOf(file) {
  return path.relative(ROOT_DIR, file).split(path.sep).join('/');
}

/**
 * Get changed files (web app, companion server) compared to base branch/ref
 */
function getChangedFiles() {
  const result = getRepoChangedFiles({ cwd: ROOT_DIR, absolute: true });
  const changed = result.files.filter((f) => {
    const rel = path.relative(ROOT_DIR, f);
    return rel.startsWith('src/') && (rel.endsWith('.ts') || rel.endsWith('.tsx'));
  });
  const changedServer = result.files.filter((f) => isServerSource(posixPathOf(f)));

  const baseLabel = result.mergeBase
    ? `${result.baseRef} (merge-base ${result.mergeBase.slice(0, 7)})`
    : result.baseRef;
  console.log(
    `${CYAN}🔍 [Architecture Diff] Checking ${changed.length + changedServer.length} changed file(s) against ${baseLabel}...${RESET}\n`,
  );
  return { web: changed, server: changedServer };
}

const games = getGameDirectories();
const { web: allFiles, server: serverFiles } = isDiff
  ? getChangedFiles()
  : { web: getSourceFiles(SRC_DIR), server: getSourceFiles(SERVER_DIR) };

const violations = {
  crossGameImports: [],
  rawStorage: [],
  nativeDialogs: [],
  largeComponents: [],
  trackedServerMedia: [],
  appBarInGames: [],
  headerHiddenCalls: [],
  gameLists: [],
  importCycles: [],
  sharedImportsGames: [],
  layerDirection: [],
  moduleDeepImports: [],
};

/** Files outside src/games that may import game modules by design (ADR-0011: the catalogue lists every game). */
const SHARED_TO_GAMES_ALLOWED = new Set(['src/lib/catalog/entries.ts']);
/** True when an import specifier of `filePath` points into src/games. */
function pointsIntoGames(filePath, specifier) {
  if (specifier.startsWith('.')) {
    const target = path.resolve(path.dirname(filePath), specifier);
    return target === GAMES_DIR || target.startsWith(GAMES_DIR + path.sep);
  }
  return /^(?:@\/|src\/)games(?:\/|$)/.test(specifier);
}
const CATALOG_IDS = catalogIds(ROOT_DIR);
/** Back-icon imports / unlabeled IconButtons per file (only files with at least one). */
const backIconCounts = {};
const iconButtonCounts = {};
const viewportCounts = {};
const viewportScanned = new Set();
/** Buttons with a radius of their own per file (only files with at least one) and the files scanned. */
const reshapedButtonCounts = {};
const reshapedButtonScanned = new Set();
/** Dropdowns without a name per file (only files with at least one) and the files scanned. */
const unnamedSelectCounts = {};
const unnamedSelectScanned = new Set();
/** Files each ratchet looked at, so diff mode compares only those. */
const backIconScanned = new Set();
const iconButtonScanned = new Set();
/** Raw media query calls per file (only files with at least one) and the files scanned. */
const mediaQueryCounts = {};
const mediaQueryScanned = new Set();
/** Imports across a server boundary per file (only files with at least one) and the files scanned. */
const serverBoundaryCounts = {};
const serverBoundaryHits = {};
const serverBoundaryScanned = new Set();
/** Hard-coded colour count per checked file (only files with at least one). */
const colorCounts = {};
/** Files the colour rule looked at, so diff mode compares only those. */
const colorScanned = new Set();

// 1. Scan files
for (const filePath of allFiles) {
  const relativePath = path.relative(ROOT_DIR, filePath);
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');

  const posixRel = relativePath.split(path.sep).join('/');

  // Check 1: Cross-Game Imports
  for (const v of findCrossGameImports(posixRel, content, games)) {
    violations.crossGameImports.push({ file: posixRel, ...v });
  }

  // Check 13: shared code must not import from src/games
  if (
    !filePath.startsWith(GAMES_DIR + path.sep) &&
    !SHARED_TO_GAMES_ALLOWED.has(posixRel) &&
    !/\.test\.tsx?$/.test(posixRel)
  ) {
    const reported = new Set();
    for (const imp of findImportSpecifiers(content)) {
      if (!pointsIntoGames(filePath, imp.specifier)) continue;
      const key = `${imp.line}:${imp.specifier}`;
      if (reported.has(key)) continue;
      reported.add(key);
      violations.sharedImportsGames.push({ file: posixRel, line: imp.line, snippet: imp.snippet });
    }
  }

  // Checks 14 and 15: layer direction and module deep imports
  for (const v of findLayerViolations(posixRel, content)) {
    violations[v.rule].push({ file: posixRel, line: v.line, snippet: v.snippet });
  }

  // Check 2: Raw localStorage / sessionStorage outside storage.ts
  if (isStorageCheckedFile(relativePath.split(path.sep).join('/'))) {
    for (const hit of findRawStorage(content)) {
      violations.rawStorage.push({ file: relativePath, ...hit });
    }
  }

  // Check 3: Native window.confirm / prompt / alert
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (
      line.includes('window.confirm') ||
      line.includes('window.prompt') ||
      line.includes('window.alert') ||
      (/\bconfirm\s*\(/.test(line) &&
        !line.includes('ConfirmDialog') &&
        !line.includes('onConfirm'))
    ) {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;

      violations.nativeDialogs.push({
        file: relativePath,
        line: i + 1,
        snippet: trimmed,
      });
    }
  }

  // Check 6: Hard-coded colours (count ratchet, evaluated after the scan)
  const posixPath = relativePath.split(path.sep).join('/');
  if (isColorCheckedFile(posixPath)) {
    colorScanned.add(posixPath);
    const colorCount = countHardcodedColors(content);
    if (colorCount > 0) colorCounts[posixPath] = colorCount;
  }

  // Check 16: `vh` sizes (use dvh)
  if (/\.(ts|tsx)$/.test(posixPath) && !/\.(test|spec)\./.test(posixPath)) {
    viewportScanned.add(posixPath);
    const n = countVhUnits(content);
    if (n > 0) viewportCounts[posixPath] = n;
  }

  // Check 17: buttons with a radius of their own (the theme decides the shape)
  if (isButtonShapeCheckedFile(posixPath)) {
    reshapedButtonScanned.add(posixPath);
    const n = findReshapedButtons(content).length;
    if (n > 0) reshapedButtonCounts[posixPath] = n;
  }

  // Check 18: dropdowns without a name
  if (isSelectNameCheckedFile(posixPath)) {
    unnamedSelectScanned.add(posixPath);
    const n = findUnnamedSelects(content).length;
    if (n > 0) unnamedSelectCounts[posixPath] = n;
  }

  // Checks 7-10: header rules (second top bar, setHeaderHidden, back icons, unlabeled IconButtons)
  if (isAppBarCheckedFile(posixPath) && countAppBarImports(content) > 0) {
    violations.appBarInGames.push({ file: posixPath });
  }
  if (!isSetHeaderHiddenAllowed(posixPath)) {
    for (const line of findSetHeaderHiddenUses(content)) {
      violations.headerHiddenCalls.push({ file: posixPath, line });
    }
  }
  if (isBackIconCheckedFile(posixPath)) {
    backIconScanned.add(posixPath);
    const n = countBackIconImports(content);
    if (n > 0) backIconCounts[posixPath] = n;
  }
  if (posixPath.endsWith('.tsx') && !/\.(test|spec)\./.test(posixPath)) {
    iconButtonScanned.add(posixPath);
    const n = findUnlabeledIconButtons(content).length;
    if (n > 0) iconButtonCounts[posixPath] = n;
  }
  if (isMediaQueryCheckedFile(posixPath)) {
    mediaQueryScanned.add(posixPath);
    const n = countRawMediaQueries(content);
    if (n > 0) mediaQueryCounts[posixPath] = n;
  }

  // Check 11: hand-kept game lists outside the catalogue
  if (isGameListCheckedFile(posixPath)) {
    for (const line of findGameLists(content, CATALOG_IDS)) {
      violations.gameLists.push({ file: posixPath, line });
    }
  }

  // Check 4: Large components (> COMPONENT_MAX_LINES for React UI .tsx files; enforced by check:budget)
  if (filePath.endsWith('.tsx') && !relativePath.includes('test')) {
    const nonCommentLines = lines.filter((l) => {
      const t = l.trim();
      return t.length > 0 && !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*');
    }).length;

    if (nonCommentLines > COMPONENT_MAX_LINES) {
      violations.largeComponents.push({
        file: relativePath,
        lines: lines.length,
        codeLines: nonCommentLines,
      });
    }
  }
}

// Check 19: boundaries inside the companion server
for (const filePath of serverFiles) {
  const file = posixPathOf(filePath);
  serverBoundaryScanned.add(file);
  const hits = findServerBoundaryViolations(file, fs.readFileSync(filePath, 'utf-8'));
  if (hits.length === 0) continue;
  serverBoundaryCounts[file] = hits.length;
  serverBoundaryHits[file] = hits;
}

// Check 5: Tracked Server Media (server/music/ or music/ must never contain git-tracked files)
try {
  const tracked = execSync('git ls-files "server/music" "music"', {
    cwd: ROOT_DIR,
    encoding: 'utf-8',
  });
  const files = tracked
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);
  violations.trackedServerMedia.push(...files);
} catch {
  // git not available or command failed
}

// 2. Output Report
console.log(`\n${BOLD}${CYAN}=== LocalGameGalaxy Architecture & Boundary Audit ===${RESET}\n`);
if (isDiff) {
  console.log(
    `Mode: ${YELLOW}Git Diff (Checking ${allFiles.length + serverFiles.length} changed files)${RESET}\n`,
  );
} else {
  console.log(
    `Mode: ${CYAN}Full Repository Scan (${allFiles.length + serverFiles.length} files)${RESET}\n`,
  );
}

// Import cycles (whole src and whole server/src, independent of --diff)
for (const dir of [SRC_DIR, SERVER_DIR]) {
  const sources = new Map(
    getSourceFiles(dir).map((f) => [posixPathOf(f), fs.readFileSync(f, 'utf-8')]),
  );
  const graph = buildImportGraph(sources);
  for (const component of findCycles(graph)) {
    violations.importCycles.push({ files: component, chain: cyclePath(component, graph) });
  }
}

// Report Import Cycles
if (violations.importCycles.length > 0) {
  console.log(`${RED}${BOLD}✖ Import Cycles Found (${violations.importCycles.length})${RESET}`);
  console.log(
    `  Rule: no import cycles in src. Move the shared part into a leaf module that both sides import (docs/tech/coding-conventions.md).`,
  );
  for (const v of violations.importCycles) {
    console.log(`  ${RED}•${RESET} ${v.files.length} files: ${v.chain.join(' -> ')}`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ No import cycles${RESET}`);
}

// Report Cross-Game Imports
if (violations.crossGameImports.length > 0) {
  console.log(
    `${RED}${BOLD}✖ Cross-Game Direct Imports Found (${violations.crossGameImports.length})${RESET}`,
  );
  console.log(
    `  Rule: Games must NEVER import from other games (docs/tech/coding-conventions.md §2).`,
  );
  for (const v of violations.crossGameImports) {
    console.log(
      `  ${RED}•${RESET} ${BOLD}${v.file}:${v.line}${RESET} (${v.currentGame} -> ${v.targetGame})`,
    );
    console.log(`    ${CYAN}${v.snippet}${RESET}`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ No Cross-Game Imports${RESET}`);
}

// Report shared code importing games
if (violations.sharedImportsGames.length > 0) {
  console.log(
    `${RED}${BOLD}✖ Shared Code Imports From src/games (${violations.sharedImportsGames.length})${RESET}`,
  );
  console.log(
    `  Rule: files outside src/games must not import from src/games. Move the shared part to src/lib, src/modules, src/components or src/context; the catalogue (src/lib/catalog/entries.ts) is the only by-design exception. (docs/tech/coding-conventions.md §2).`,
  );
  for (const v of violations.sharedImportsGames) {
    console.log(`  ${RED}•${RESET} ${BOLD}${v.file}:${v.line}${RESET}`);
    console.log(`    ${CYAN}${v.snippet}${RESET}`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ Shared code does not import from src/games${RESET}`);
}

// Report layer direction and module deep imports (rules 14, 15)
const LAYER_REPORTS = [
  {
    key: 'layerDirection',
    title: 'Layer Direction',
    ok: 'Layer direction respected (lib/hooks/types -> modules -> components/context -> features)',
    rule: 'a lower layer must not import a higher one (order: lib, hooks, types -> modules -> components, context -> features -> games). Move the shared part down into a leaf file in the lower layer, or pass the higher-layer piece in as a prop/callback. By-design exception: src/lib/catalog/entries.ts. The UI primitives every layer may import (LEAF_UI_PRIMITIVES) import only react, MUI, react-i18next, src/lib and each other.',
  },
  {
    key: 'moduleDeepImports',
    title: 'Module Deep Imports',
    ok: 'Modules are imported through their entry points',
    rule: 'import a module through src/modules/<m> (its index.ts) or a declared sub-entry, never an internal file. Export what you need from the module index, or declare a sub-entry with a reason in DECLARED_SUB_ENTRIES (scripts/lib/layer-rules.mjs).',
  },
];
for (const { key, title, ok, rule } of LAYER_REPORTS) {
  if (violations[key].length > 0) {
    console.log(`${RED}${BOLD}✖ ${title} (${violations[key].length})${RESET}`);
    console.log(`  Rule: ${rule}`);
    for (const v of violations[key]) {
      console.log(`  ${RED}•${RESET} ${BOLD}${v.file}:${v.line}${RESET}`);
      console.log(`    ${CYAN}${v.snippet}${RESET}`);
    }
    console.log('');
  } else {
    console.log(`${GREEN}✔ ${ok}${RESET}`);
  }
}

// Report Raw Storage
if (violations.rawStorage.length > 0) {
  console.log(
    `${RED}${BOLD}✖ Raw localStorage / sessionStorage Bypasses Found (${violations.rawStorage.length})${RESET}`,
  );
  console.log(
    `  Rule: All storage must use src/lib/storage.ts with STORAGE_KEYS (docs/tech/coding-conventions.md §2).`,
  );
  for (const v of violations.rawStorage.slice(0, 10)) {
    console.log(`  ${RED}•${RESET} ${v.file}:${v.line} -> ${CYAN}${v.snippet}${RESET}`);
  }
  if (violations.rawStorage.length > 10) {
    console.log(`  ... and ${violations.rawStorage.length - 10} more occurrences.`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ No raw localStorage/sessionStorage bypasses${RESET}`);
}

// Report Native Dialogs
if (violations.nativeDialogs.length > 0) {
  console.log(
    `${RED}${BOLD}✖ Native window.confirm / prompt / alert Found (${violations.nativeDialogs.length})${RESET}`,
  );
  console.log(
    `  Rule: Always use MUI Dialog or ConfirmDialog (docs/tech/coding-conventions.md §2).`,
  );
  for (const v of violations.nativeDialogs) {
    console.log(`  ${RED}•${RESET} ${v.file}:${v.line} -> ${CYAN}${v.snippet}${RESET}`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ No blocking window.confirm/prompt/alert${RESET}`);
}

// Report second top bars (AppBar in games)
if (violations.appBarInGames.length > 0) {
  console.log(
    `${RED}${BOLD}✖ MUI AppBar Imported In A Game (${violations.appBarInGames.length})${RESET}`,
  );
  console.log(
    `  Rule: GlobalHeader is the only top bar. Set the title with usePageTitle() and actions with useHeaderLayout() (setHomeAction, setMenuItems, setCustomHeaderActions); for a dialog use <DialogTitle> (DESIGN.md §6, AGENTS.md §4).`,
  );
  for (const v of violations.appBarInGames) console.log(`  ${RED}•${RESET} ${v.file}`);
  console.log('');
} else {
  console.log(`${GREEN}✔ No AppBar in games (GlobalHeader is the only top bar)${RESET}`);
}

// Report hand-kept game lists
if (violations.gameLists.length > 0) {
  console.log(`${RED}${BOLD}✖ Hand-Kept Game List (${violations.gameLists.length})${RESET}`);
  console.log(
    `  Rule: games are listed only in src/lib/catalog/entries.ts; derive lists with src/lib/catalog/views.ts (ADR-0011). A wire-format list kept in step by a test may carry \`game-list-ok\` on the line before.`,
  );
  for (const v of violations.gameLists) console.log(`  ${RED}•${RESET} ${v.file}:${v.line}`);
  console.log('');
} else {
  console.log(`${GREEN}✔ No hand-kept game lists outside the catalogue${RESET}`);
}

// Report setHeaderHidden calls outside the allowlist
if (violations.headerHiddenCalls.length > 0) {
  console.log(
    `${RED}${BOLD}✖ setHeaderHidden Used Outside The Allowlist (${violations.headerHiddenCalls.length})${RESET}`,
  );
  console.log(
    `  Rule: A running game never hides GlobalHeader; back/exit is the header arrow (useHeaderLayout().setHomeAction). Only Melodiq Notes immersive mode (src/games/melodiq-notes/stage/useImmersive.ts) may hide it. Allowlist: scripts/lib/header-rules.mjs.`,
  );
  for (const v of violations.headerHiddenCalls) {
    console.log(`  ${RED}•${RESET} ${v.file}:${v.line}`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ setHeaderHidden only used by the allowlist${RESET}`);
}

// Report Tracked Server Media
if (violations.trackedServerMedia.length > 0) {
  console.log(
    `${RED}${BOLD}✖ Tracked Server Music / Media Files Found (${violations.trackedServerMedia.length})${RESET}`,
  );
  console.log(
    `  Rule: Server songs and audio stems must NEVER be tracked in Git (docs/tech/coding-conventions.md §2).`,
  );
  for (const f of violations.trackedServerMedia) {
    console.log(`  ${RED}•${RESET} ${f}`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ No tracked server music/media files${RESET}`);
}

// Report Large Components
if (violations.largeComponents.length > 0) {
  console.log(
    `${YELLOW}${BOLD}⚠ Components Exceeding ${COMPONENT_MAX_LINES} Lines (${violations.largeComponents.length})${RESET}`,
  );
  console.log(
    `  Rule: Keep components at most ${COMPONENT_MAX_LINES} lines (docs/tech/coding-conventions.md §1); \`npm run check:budget\` enforces it.`,
  );
  const sorted = [...violations.largeComponents].sort((a, b) => b.lines - a.lines);
  for (const v of sorted.slice(0, 10)) {
    console.log(
      `  ${YELLOW}•${RESET} ${v.file} (${BOLD}${v.lines} lines${RESET}, ${v.codeLines} code lines)`,
    );
  }
  if (sorted.length > 10) {
    console.log(`  ... and ${sorted.length - 10} more large components.`);
  }
  console.log('');
} else {
  console.log(`${GREEN}✔ All components within line budget${RESET}`);
}

// Report Hard-coded Colours (per-file count ratchet)
const writeColorBaseline = (counts) =>
  fs.writeFileSync(COLOR_BASELINE_FILE, `${JSON.stringify(sortCounts(counts), null, 2)}\n`);
const readColorBaseline = () =>
  fs.existsSync(COLOR_BASELINE_FILE)
    ? JSON.parse(fs.readFileSync(COLOR_BASELINE_FILE, 'utf-8'))
    : {};

if (colorMode === 'init' || colorMode === 'update') {
  if (isDiff) {
    console.error(`${RED}--init-colors / --update-colors need a full scan (no --diff).${RESET}`);
    process.exit(1);
  }
  const fullBaseline = readColorBaseline();
  const { increased: grown } = compareToBaseline(colorCounts, fullBaseline);
  if (colorMode === 'update' && grown.length > 0) {
    console.error(`${RED}Colour counts grew; fix them first (baselines are never raised).${RESET}`);
    for (const g of grown) {
      console.error(`  ${RED}•${RESET} ${g.file}: ${g.current} > ${g.baseline}`);
    }
    process.exit(1);
  }
  writeColorBaseline(colorMode === 'init' ? colorCounts : lowerBaseline(colorCounts, fullBaseline));
  console.log(`${GREEN}✔ Wrote scripts/hardcoded-color-baselines.json${RESET}`);
  process.exit(0);
}

const fullColorBaseline = readColorBaseline();
// In diff mode only the changed (and checked) files take part in the comparison.
const scopedBaseline = isDiff
  ? Object.fromEntries(Object.entries(fullColorBaseline).filter(([f]) => colorScanned.has(f)))
  : fullColorBaseline;
const { increased: colorIncreased, stale: colorStale } = compareToBaseline(
  colorCounts,
  scopedBaseline,
);
const colorTotal = Object.values(colorCounts).reduce((sum, n) => sum + n, 0);
let colorFailed = false;

if (colorIncreased.length > 0) {
  colorFailed = true;
  console.log(
    `${RED}${BOLD}✖ Hard-coded Colours Increased (${colorIncreased.length} file(s))${RESET}`,
  );
  console.log(
    `  Rule: Use theme tokens (theme.palette.*, piece palette), not hex / rgb() literals (DESIGN.md §2, docs/tech/coding-conventions.md §2). Baselines are never raised.`,
  );
  for (const { file, baseline: allowed, current } of colorIncreased) {
    console.log(`  ${RED}•${RESET} ${file}: ${current} colour literal(s), allowed ${allowed}`);
  }
  console.log('');
} else {
  console.log(
    `${GREEN}✔ No new hard-coded colours (${colorTotal} existing literal(s) in ${Object.keys(colorCounts).length} file(s), none above baseline)${RESET}`,
  );
}

if (colorStale.length > 0) {
  if (isDiff) {
    console.log(
      `${YELLOW}ℹ ${colorStale.length} colour baseline(s) are higher than the current count - run \`npm run check:architecture -- --update-colors\`.${RESET}`,
    );
  } else {
    colorFailed = true;
    console.log(
      `${YELLOW}${BOLD}✖ Hard-coded colours were removed - lock in the progress (${colorStale.length} file(s))${RESET}`,
    );
    for (const { file, baseline: allowed, current } of colorStale) {
      console.log(
        `  ${YELLOW}•${RESET} ${file}: ${current} colour literal(s), baseline ${allowed}`,
      );
    }
    console.log(
      `  Run \`npm run check:architecture -- --update-colors\` and commit scripts/hardcoded-color-baselines.json.\n`,
    );
  }
}

// Header ratchets: back icons and unlabeled IconButtons (per-file counts, never fail on decrease)
const RATCHETS = [
  {
    title: 'Back-Arrow Icons Increased',
    unit: 'back icon import(s)',
    file: BACK_ICON_BASELINE_FILE,
    label: 'scripts/back-icon-baselines.json',
    counts: backIconCounts,
    scanned: backIconScanned,
    rule: 'Back/exit belongs in the global header: useHeaderLayout().setHomeAction (no in-body back buttons). Pager/wizard arrows inside a dialog are the legitimate exception and need a baseline entry (npm run check:architecture -- --init-ratchets, then review the diff). Baselines are never raised silently.',
  },
  {
    title: 'IconButtons Without An Accessible Name Increased',
    unit: 'unlabeled IconButton(s)',
    file: null,
    label: 'unlabeled IconButtons',
    counts: iconButtonCounts,
    scanned: iconButtonScanned,
    rule: 'Every icon-only button needs a name for screen readers: add aria-label={t(...)} (or wrap it in <Tooltip title={t(...)}>). No exceptions.',
  },
  {
    title: 'Dropdowns Without An Accessible Name Increased',
    unit: 'unnamed Select(s) / unconnected InputLabel(s)',
    file: null,
    label: 'unnamed dropdowns',
    counts: unnamedSelectCounts,
    scanned: unnamedSelectScanned,
    rule: "A label drawn next to a Select does not name it for screen readers: <InputLabel id={labelId}> plus <Select labelId={labelId}> with labelId = useId(); without a label inputProps={{ 'aria-label': t(...) }}; or a <TextField select label={t(...)}>. No exceptions.",
  },
  {
    title: 'Raw Media Queries Increased',
    unit: 'raw useMediaQuery / matchMedia call(s)',
    file: MEDIA_QUERY_BASELINE_FILE,
    label: 'scripts/media-query-baselines.json',
    counts: mediaQueryCounts,
    scanned: mediaQueryScanned,
    rule: 'Use the shared breakpoint hooks from src/hooks/useBreakpoint.ts (useIsPhone, useIsDesktop) instead of calling MUI useMediaQuery or window.matchMedia. A genuine one-off query needs a baseline entry (npm run check:architecture -- --init-ratchets, then review the diff). Baselines are never raised silently.',
  },
  {
    title: 'vh Sizes Increased',
    unit: 'vh size(s)',
    file: null,
    label: 'vh sizes',
    counts: viewportCounts,
    scanned: viewportScanned,
    rule: 'Use dvh (or %) instead of vh: phone browser bars otherwise cover content. No exceptions.',
  },
  {
    title: 'Buttons With Their Own Corners Increased',
    unit: 'button(s) with a borderRadius',
    file: null,
    allowed: BUTTON_RADIUS_EXCEPTIONS,
    label: 'BUTTON_RADIUS_EXCEPTIONS (scripts/lib/button-shape.mjs)',
    counts: reshapedButtonCounts,
    scanned: reshapedButtonScanned,
    rule: 'Buttons take their 12px corners from the theme (DESIGN.md §5): remove the borderRadius. Only keypad keys are exempt (BUTTON_RADIUS_EXCEPTIONS in scripts/lib/button-shape.mjs).',
  },
  {
    title: 'Companion Server Boundary Crossings Increased',
    unit: 'import(s) across a server boundary',
    file: SERVER_BOUNDARY_BASELINE_FILE,
    label: 'scripts/server-boundary-baselines.json',
    counts: serverBoundaryCounts,
    hits: serverBoundaryHits,
    scanned: serverBoundaryScanned,
    rule: 'In server/src only core/app.ts and core/pluginLoader.ts import plugins; what the core needs lives in the core, or the plugin passes it in. A plugin imports another one only through its entry file plugins/<plugin>/api.ts. Types count as well (docs/tech/architecture.md §3.6). Baselines are never raised.',
  },
];
const readRatchetBaseline = (file) =>
  file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) : {};

if (ratchetMode === 'init' || ratchetMode === 'update') {
  if (isDiff) {
    console.error(
      `${RED}--init-ratchets / --update-ratchets need a full scan (no --diff).${RESET}`,
    );
    process.exit(1);
  }
  for (const r of RATCHETS.filter((x) => x.file)) {
    const existing = readRatchetBaseline(r.file);
    const { increased } = compareToBaseline(r.counts, existing);
    if (ratchetMode === 'update' && increased.length > 0) {
      console.error(
        `${RED}${r.label}: counts grew; fix them first (baselines are never raised).${RESET}`,
      );
      for (const g of increased)
        console.error(`  ${RED}•${RESET} ${g.file}: ${g.current} > ${g.baseline}`);
      process.exit(1);
    }
    const next = ratchetMode === 'init' ? r.counts : lowerBaseline(r.counts, existing);
    fs.writeFileSync(r.file, `${JSON.stringify(sortCounts(next), null, 2)}\n`);
    console.log(`${GREEN}✔ Wrote ${r.label}${RESET}`);
  }
  process.exit(0);
}

let ratchetFailed = false;
for (const r of RATCHETS) {
  const full = r.allowed ?? readRatchetBaseline(r.file);
  const scoped = isDiff
    ? Object.fromEntries(Object.entries(full).filter(([f]) => r.scanned.has(f)))
    : full;
  const { increased, stale } = compareToBaseline(r.counts, scoped);
  const total = Object.values(r.counts).reduce((sum, n) => sum + n, 0);
  if (increased.length > 0) {
    ratchetFailed = true;
    console.log(`${RED}${BOLD}✖ ${r.title} (${increased.length} file(s))${RESET}`);
    console.log(`  Rule: ${r.rule}`);
    for (const { file, baseline: allowed, current } of increased) {
      console.log(`  ${RED}•${RESET} ${file}: ${current} ${r.unit}, allowed ${allowed}`);
      for (const hit of r.hits?.[file] ?? []) {
        console.log(`    ${CYAN}line ${hit.line}: ${hit.snippet}${RESET}`);
      }
    }
    console.log('');
  } else {
    console.log(
      r.file || r.allowed
        ? `${GREEN}✔ ${r.unit} not above baseline (${total} in ${Object.keys(r.counts).length} file(s))${RESET}`
        : `${GREEN}✔ no ${r.unit} found (${total})${RESET}`,
    );
  }
  if (stale.length > 0) {
    // Informational only: other branches remove these concurrently, so a decrease must not fail.
    console.log(
      `${YELLOW}ℹ ${stale.length} ${r.label} entr${stale.length === 1 ? 'y is' : 'ies are'} higher than the current count - lower with \`npm run check:architecture -- --update-ratchets\`.${RESET}`,
    );
  }
}

if (colorFailed || ratchetFailed) {
  const failed = [
    colorFailed && 'hard-coded colour ratchet',
    ratchetFailed && 'header / accessibility / shape / server boundary ratchet',
  ];
  console.error(
    `${RED}${BOLD}✖ Architecture gate failed: ${failed.filter(Boolean).join(' and ')}.${RESET}\n`,
  );
  process.exit(1);
}

// Summary and Exit Code
const critical = criticalViolations(violations);

if (critical.length === 0) {
  console.log(`${GREEN}${BOLD}🎉 Architecture Audit Passed! All boundaries respected.${RESET}\n`);
  process.exit(0);
}

console.log(
  `${BOLD}Summary: ${RED}${critical.length} critical violations${RESET}, ${YELLOW}${violations.largeComponents.length} oversized components.${RESET}`,
);
console.error(
  `\n${RED}${BOLD}✖ Architecture gate failed: Found ${critical.length} critical boundary violation(s).${RESET}\n`,
);
for (const v of critical) {
  console.error(`  ${RED}• [${v.type}] ${v.file}${RESET} (${v.detail})`);
}
console.error('');
process.exit(1);
