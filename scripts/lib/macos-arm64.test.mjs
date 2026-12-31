import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  attachableFiles,
  newestRelease,
  pendingFiles,
  standInLabel,
  standInsFor,
} from './macos-arm64.mjs';

const SERVER = 'nexumia-server-macos-arm64.tar.gz';
const HOST = 'nexumia-host-macos-arm64.dmg';
const INTEL = ['nexumia-server-macos.tar.gz', 'nexumia-host-macos.dmg'];

const release = (tag_name, assets, rest = {}) => ({
  tag_name,
  draft: false,
  prerelease: false,
  assets: assets.map((asset) => ({
    label: '',
    state: 'uploaded',
    ...(typeof asset === 'string' ? { name: asset } : asset),
  })),
  ...rest,
});
const standIn = (name, tag) => ({ name, label: standInLabel(name, tag) });

test('a release waits for the arm64 files it lacks', () => {
  assert.deepEqual(pendingFiles(release('v1.7.0', INTEL)), [SERVER, HOST]);
  assert.deepEqual(pendingFiles(release('v1.7.0', [...INTEL, SERVER])), [HOST]);
  assert.deepEqual(pendingFiles(release('v1.7.0', [...INTEL, SERVER, HOST])), []);
});

test('a stand-in and a broken upload still count as missing', () => {
  const broken = { name: HOST, state: 'starter' };
  assert.deepEqual(pendingFiles(release('v1.7.0', [...INTEL, standIn(SERVER, 'v1.5.0'), broken])), [
    SERVER,
    HOST,
  ]);
});

test('a build may attach its files before the Intel ones are there (#2513)', () => {
  const draft = (assets) => release('v1.7.0', assets, { draft: true });
  assert.deepEqual(attachableFiles(draft([])), [SERVER, HOST]);
  assert.deepEqual(attachableFiles(draft([INTEL[0], SERVER, standIn(HOST, 'v1.6.0')])), [HOST]);
  assert.deepEqual(attachableFiles(draft([SERVER, HOST])), []);
});

test('a release from before the desktop app does not wait for its package', () => {
  assert.deepEqual(pendingFiles(release('v1.5.0', [INTEL[0], SERVER])), []);
});

test('the newest release goes by version and skips drafts, pre-releases and Ludus', () => {
  const releases = [
    release('v1.9.0', []),
    release('v1.10.0', []),
    release('v1.11.0', [], { draft: true }),
    release('v1.12.0', [], { prerelease: true }),
    release('ludus-v2.0.0', []),
    release('ludus-nightly', []),
  ];
  assert.equal(newestRelease(releases).tag_name, 'v1.10.0');
  assert.equal(newestRelease([]), undefined);
});

test('the stand-in comes from the last earlier release with a build of its own', () => {
  const draft = release('v1.10.0', INTEL, { draft: true });
  const releases = [
    draft,
    release('v1.11.0', [...INTEL, SERVER]),
    release('v1.9.0', [...INTEL, standIn(SERVER, 'v1.8.0')]),
    release('v1.8.0', [INTEL[0], SERVER]),
    release('v1.7.0', [INTEL[0], SERVER]),
  ];
  assert.deepEqual(standInsFor(draft, releases), [
    { file: SERVER, from: 'v1.8.0' },
    { file: HOST, from: undefined },
  ]);
});

test('a file that is there in any form needs no stand-in', () => {
  const draft = release('v1.7.0', [...INTEL, SERVER, standIn(HOST, 'v1.6.0')], { draft: true });
  assert.deepEqual(standInsFor(draft, [draft, release('v1.6.0', [SERVER, HOST])]), []);
});

// GitHub cancels a job that gets no macOS arm64 runner within 15 minutes. In these workflows that
// kept a release a draft, turned pull requests red and held back the other systems' packages.
test('no release, pull request or package of another system waits for a macOS arm64 runner', () => {
  const dir = new URL('../../.github/workflows/', import.meta.url);
  // macos-15, macos-latest, macos-15-xlarge …: every macOS label is arm64 unless it says Intel
  const arm64Mac = /\bmacos-(?!\S*(?:intel|-large))[a-z0-9-]+/;
  const users = fs.readdirSync(dir).filter((file) =>
    fs
      .readFileSync(new URL(file, dir), 'utf8')
      .split('\n')
      .some((line) => /\brunner:|runs-on:/.test(line) && arm64Mac.test(line)),
  );
  assert.deepEqual(users, ['macos-arm64.yml']);
  const workflow = fs.readFileSync(new URL('macos-arm64.yml', dir), 'utf8');
  assert.doesNotMatch(workflow, /^ {2}(pull_request|workflow_call)/m);
});
