import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildDate, buildVersion } from './build-version.mjs';

const SHA = '21877518aabbccddeeff00112233445566778899';
const DATE = '2026-12-31T23:25:13+01:00';

const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: {
      PATH: process.env.PATH,
      GIT_CONFIG_GLOBAL: os.devNull,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'test',
      GIT_AUTHOR_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.invalid',
      GIT_COMMITTER_DATE: DATE,
    },
  });
const commit = (dir) => git(dir, 'commit', '-q', '--allow-empty', '-m', 'work');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-version-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** `main` with the releases v1.5.0 and v1.6.0. */
function repository(t) {
  const dir = tempDir(t);
  git(dir, 'init', '-q', '-b', 'main');
  for (const tag of ['v1.5.0', 'v1.6.0']) {
    commit(dir);
    git(dir, 'tag', tag);
  }
  return dir;
}

test('counts the commits since the release, whose own build has no number', (t) => {
  const dir = repository(t);
  assert.equal(buildVersion(dir, '1.6.0', SHA), '1.6.0 (21877518)');
  commit(dir);
  assert.equal(buildVersion(dir, '1.6.0', SHA), '1.6.0+1 (21877518)');
  commit(dir);
  assert.equal(buildVersion(dir, '1.6.0', SHA), '1.6.0+2 (21877518)');
  assert.equal(buildVersion(dir, '1.6.0'), '1.6.0+2');
});

test('counts a merged branch once, however many commits it has', (t) => {
  const dir = repository(t);
  git(dir, 'switch', '-q', '-c', 'feature');
  commit(dir);
  commit(dir);
  git(dir, 'switch', '-q', 'main');
  git(dir, 'merge', '-q', '--no-ff', '-m', 'merge', 'feature');
  assert.equal(buildVersion(dir, '1.6.0', SHA), '1.6.0+1 (21877518)');
});

test('leaves the number out while the release has no tag yet', (t) => {
  const dir = repository(t);
  commit(dir);
  assert.equal(buildVersion(dir, '1.7.0', SHA), '1.7.0 (21877518)');
});

test('takes the date of the commit', (t) => {
  assert.equal(Date.parse(buildDate(repository(t))), Date.parse(DATE));
});

test('a checkout of one commit has no number, but the date', (t) => {
  const dir = repository(t);
  commit(dir);
  const shallow = path.join(tempDir(t), 'clone');
  git(dir, 'clone', '-q', '--depth', '1', pathToFileURL(dir).href, shallow);
  assert.equal(buildVersion(shallow, '1.6.0', SHA), '1.6.0 (21877518)');
  assert.equal(Date.parse(buildDate(shallow)), Date.parse(DATE));
});

test('builds without a repository', (t) => {
  const dir = tempDir(t);
  assert.equal(buildVersion(dir, '1.6.0'), '1.6.0');
  assert.equal(buildDate(dir), '');
});
