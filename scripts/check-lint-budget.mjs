#!/usr/bin/env node
/**
 * ESLint ratchets per file: the number of warnings, and for a file over the `max-lines` limit the
 * number of its lines. Errors are handled by `npm run lint`.
 *
 *   node scripts/check-lint-budget.mjs           # fail if any file is above its baseline,
 *                                                # or if a baseline is higher than the current count
 *   node scripts/check-lint-budget.mjs --update  # lower stale baselines (never raises them)
 *   node scripts/check-lint-budget.mjs --init    # write the baselines from the current state
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import {
  countLongFiles,
  countWarnings,
  compareToBaseline,
  lowerBaseline,
  sortCounts,
} from './lib/lint-budget.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv.includes('--init')
  ? 'init'
  : process.argv.includes('--update')
    ? 'update'
    : 'check';

const results = await new ESLint({ cwd: ROOT_DIR }).lintFiles(['.']);

const ratchets = [
  {
    file: 'scripts/lint-warning-baselines.json',
    current: countWarnings(results, ROOT_DIR),
    unit: 'warning(s)',
    fix: 'Fix the new warnings (`npx eslint <file>`).',
  },
  {
    file: 'scripts/line-count-baselines.json',
    current: countLongFiles(results, ROOT_DIR),
    unit: 'line(s) without blank lines and comments',
    fix: 'A file over the max-lines limit may not grow: move a part of it into its own file.',
  },
];

const writeBaseline = (file, counts) =>
  fs.writeFileSync(path.join(ROOT_DIR, file), `${JSON.stringify(sortCounts(counts), null, 2)}\n`);

if (mode === 'init') {
  for (const { file, current } of ratchets) {
    writeBaseline(file, current);
    console.log(`✔ Wrote ${Object.keys(current).length} file baselines to ${file}`);
  }
  process.exit(0);
}

for (const ratchet of ratchets) {
  const file = path.join(ROOT_DIR, ratchet.file);
  ratchet.baseline = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  Object.assign(ratchet, compareToBaseline(ratchet.current, ratchet.baseline));
}

const increased = ratchets.filter((r) => r.increased.length > 0);
for (const { increased: files, unit, fix } of increased) {
  console.error('\n❌ [Lint Budget] Above the baseline:');
  for (const { file, baseline: allowed, current: count } of files) {
    console.error(`   ⛔ ${file}: ${count} ${unit}, allowed ${allowed}`);
  }
  console.error(`\n💡 ${fix} Baselines are never raised.\n`);
}
if (increased.length > 0) process.exit(1);

if (mode === 'update') {
  for (const { file, current, baseline, stale } of ratchets) {
    writeBaseline(file, lowerBaseline(current, baseline));
    console.log(`✔ Lowered ${stale.length} baseline(s) in ${file}`);
  }
  process.exit(0);
}

const improved = ratchets.filter((r) => r.stale.length > 0);
for (const { stale, unit, file: baselineFile } of improved) {
  console.error('\n❌ [Lint Budget] Below the baseline — lock in the progress:');
  for (const { file, baseline: allowed, current: count } of stale) {
    console.error(`   ✨ ${file}: ${count} ${unit}, baseline ${allowed}`);
  }
  console.error(`\n💡 Run \`npm run check:lint-budget -- --update\` and commit ${baselineFile}.\n`);
}
if (improved.length > 0) process.exit(1);

const [warnings, lines] = ratchets.map((r) => Object.values(r.current));
console.log(
  `✔ Lint budget passed: ${warnings.reduce((sum, n) => sum + n, 0)} warning(s) in ${warnings.length} file(s) and ${lines.length} file(s) over the line limit, none above baseline.`,
);
