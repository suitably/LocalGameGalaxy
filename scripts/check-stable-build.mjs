#!/usr/bin/env node
/**
 * A deploy that changes nothing in the app must not make every user download it again (#2593).
 *
 *   npm run check:stable-build
 *
 * Builds the app twice from the same source, as two commits with different What's New texts would, and
 * fails when more than the start page, the service worker and those texts differ: a name or a text that
 * comes with every commit has got into the code, and the chunks that import it were renamed with it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'vite';

/** Files every deploy may change; `security.txt` is not part of the precache. */
const MAY_DIFFER = new Set([
  'index.html',
  'sw.js',
  '.well-known/security.txt',
  'whats-new/releases.js',
  'whats-new/unreleased.js',
]);
/** Must differ, or the two builds were the same and prove nothing. */
const MUST_DIFFER = ['index.html', 'sw.js', 'whats-new/releases.js', 'whats-new/unreleased.js'];

const otherNews = {
  name: 'other-news',
  enforce: 'pre',
  load(id) {
    if (id === '\0virtual:unreleased-changes') {
      return 'export default [{ type: "fixed", en: "Other", de: "Anders" }];';
    }
    return id.endsWith('/src/lib/whatsNew/releases.json') ? '[]' : undefined;
  },
};

async function buildAs(commit, outDir, plugins = []) {
  process.env.GITHUB_SHA = commit;
  await build({ logLevel: 'error', plugins, build: { outDir, emptyOutDir: true } });
}

function readFiles(dir) {
  const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true });
  return new Map(
    files
      .filter((file) => file.isFile())
      .map((file) => path.join(file.parentPath, file.name))
      .map((file) => [path.relative(dir, file).replaceAll(path.sep, '/'), fs.readFileSync(file)]),
  );
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stable-build-'));
try {
  await buildAs('1'.repeat(40), path.join(tmp, 'one'));
  await buildAs('2'.repeat(40), path.join(tmp, 'two'), [otherNews]);
  const one = readFiles(path.join(tmp, 'one'));
  const two = readFiles(path.join(tmp, 'two'));

  const differs = (name) => !one.get(name)?.equals(two.get(name) ?? Buffer.alloc(0));
  const problems = [...two.keys()]
    .filter((name) => !MAY_DIFFER.has(name) && differs(name))
    .map((name) => `${name} changes with every deploy`);
  for (const name of MUST_DIFFER) {
    if (!one.has(name) || !two.has(name)) problems.push(`${name} is missing`);
    else if (!differs(name)) problems.push(`${name} is the same in both builds`);
  }

  // Both builds are of one commit for git, so its date cannot differ: look for it in the code.
  const date = /<meta name="app-build-date" content="([^"]*)"/.exec(one.get('index.html'))?.[1];
  if (date === undefined) problems.push('index.html does not name the date of the build');
  for (const [name, body] of one) {
    if (date && name.endsWith('.js') && body.includes(date)) {
      problems.push(`${name} contains the date of the build`);
    }
  }

  if (problems.length > 0) {
    console.error(`Not a stable build (docs/tech/deployment.md §2):\n  ${problems.join('\n  ')}`);
    process.exitCode = 1;
  } else {
    console.log(`Stable build: ${two.size} files, only those of the deploy itself differ.`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
