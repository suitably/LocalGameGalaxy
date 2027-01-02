#!/usr/bin/env node
/**
 * Line-coverage ratchet for the logic/ folders under src/, src/lib and src/modules (#850, #2611). Reads
 * coverage/coverage-summary.json written by `npm run test:coverage`; it does not run tests itself.
 *
 *   node scripts/check-coverage.mjs           # fail if a listed file drops > 2 points or is gone, or a
 *                                             # new file with >= 30 lines has < 60 % line coverage
 *   node scripts/check-coverage.mjs --update  # raise floors, add new files, remove gone ones
 *   ... --update --allow-drop <file>          # also lower the floor of <file> (repeatable)
 *   node scripts/check-coverage.mjs --init    # rewrite every floor from the summary
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_DROP,
  NEW_FILE_MIN_LINES,
  NEW_FILE_MIN_PCT,
  buildBaseline,
  compareCoverage,
  guardedCoverage,
} from './lib/coverage-ratchet.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SUMMARY_FILE = path.join(ROOT_DIR, 'coverage', 'coverage-summary.json');
const BASELINE_FILE = path.join(ROOT_DIR, 'scripts', 'coverage-baselines.json');

if (!fs.existsSync(SUMMARY_FILE)) {
  console.error(
    '❌ [Coverage] coverage/coverage-summary.json not found. Run `npm run test:coverage` first.',
  );
  process.exit(1);
}

const current = guardedCoverage(JSON.parse(fs.readFileSync(SUMMARY_FILE, 'utf8')), ROOT_DIR);

const baseline = fs.existsSync(BASELINE_FILE)
  ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'))
  : {};
const args = process.argv.slice(2);
const init = args.includes('--init');

if (init || args.includes('--update')) {
  const allowDrop = new Set(args.filter((_, i) => args[i - 1] === '--allow-drop'));
  const next = buildBaseline(current, init ? {} : baseline, allowDrop);
  fs.writeFileSync(BASELINE_FILE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(
    `✔ Wrote ${Object.keys(next).length} file baselines to scripts/coverage-baselines.json`,
  );
  process.exit(0);
}

const { dropped, raised, weakNew, missing } = compareCoverage(current, baseline);

if (dropped.length > 0 || weakNew.length > 0 || missing.length > 0) {
  console.error('\n❌ [Coverage] line coverage ratchet failed:');
  for (const { file, baseline: was, current: now } of dropped) {
    console.error(`   ⛔ ${file}: ${now} % lines, baseline ${was} % (max drop ${MAX_DROP} points)`);
  }
  for (const { file, lines, current: now } of weakNew) {
    console.error(
      `   ⛔ ${file}: new file, ${lines} lines, ${now} % covered (need ${NEW_FILE_MIN_PCT} % from ${NEW_FILE_MIN_LINES} lines)`,
    );
  }
  for (const file of missing) {
    console.error(`   ⛔ ${file}: in the baseline but not in the coverage report`);
  }
  console.error(
    '\n💡 Add Vitest tests next to the file. For a moved file, rename its key in scripts/coverage-baselines.json. After a deliberate change run `npm run check:coverage -- --update` (`--allow-drop <file>` lowers one floor).\n',
  );
  process.exit(1);
}

if (raised.length > 0) {
  console.log(
    `ℹ ${raised.length} file(s) are above their baseline; lock it in with \`npm run check:coverage -- --update\`.`,
  );
}
console.log(
  `✔ Coverage ratchet passed: ${Object.keys(current).length} file(s), none dropped more than ${MAX_DROP} points.`,
);
