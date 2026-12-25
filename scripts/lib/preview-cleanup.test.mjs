import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { workerNameOf, wranglerDeleteArgs } from './preview-cleanup.mjs';

const args = (branch) =>
  wranglerDeleteArgs({ branch, workerName: 'nexumia', wranglerVersion: '4.1.0' });

test('passes a branch name on as one argument', () => {
  assert.deepEqual(args('bugfix/12-a_b.c'), [
    '--yes',
    'wrangler@4.1.0',
    'preview',
    'delete',
    '--name',
    'bugfix/12-a_b.c',
    '-y',
    '--worker-name',
    'nexumia',
  ]);
});

test('refuses names a shell or wrangler would read as more than a name', () => {
  for (const name of ['x$(id)', 'x`id`', 'x";id;"', 'a b', 'a&b', '--all', '-y', '', 'a\nb'])
    assert.equal(args(name), null, name);
});

test('reads the worker name from JSON with comments', () => {
  assert.equal(workerNameOf('{ // "name": "no"\n "url": "https://x", /* y */ "name": "w" }'), 'w');
  const own = new URL('../../wrangler.jsonc', import.meta.url);
  assert.equal(workerNameOf(fs.readFileSync(own, 'utf8')), 'nexumia');
});

test('the cleanup script starts no shell', () => {
  const script = new URL('../cleanup-cloudflare-previews.mjs', import.meta.url);
  assert.doesNotMatch(fs.readFileSync(script, 'utf8'), /\bexec(Sync)?\(|shell:/);
});
