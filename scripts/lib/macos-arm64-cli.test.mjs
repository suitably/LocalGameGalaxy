/** scripts/macos-arm64.mjs against a stand-in for the GitHub CLI that keeps the releases in a file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../macos-arm64.mjs', import.meta.url));
const SERVER = 'nexumia-server-macos-arm64.tar.gz';
const INTEL = 'nexumia-server-macos.tar.gz';

const FAKE_GH = `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const file = process.env.FAKE_STATE;
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
const find = (tag) => state.releases.find((r) => r.tag_name === tag);
const [area, verb] = args;
if (area === 'api' && args[1].includes('/releases?')) console.log(JSON.stringify(state.releases));
else if (area === 'api' && args[1].includes('/runs?')) console.log(JSON.stringify({ workflow_runs: state.runs }));
else if (area === 'api') {
  const id = Number(path.basename(args[1]));
  const release = state.releases.find((r) => r.assets.some((a) => a.id === id));
  if (args[3] === 'DELETE') release.assets = release.assets.filter((a) => a.id !== id);
  else {
    const fields = Object.fromEntries(args.filter((_, i) => args[i - 1] === '-f').map((f) => f.split('=')));
    if (release.assets.some((a) => a.name === fields.name)) process.exit(1);
    Object.assign(release.assets.find((a) => a.id === id), fields);
  }
} else if (area === 'release' && verb === 'download') {
  const asset = find(args[2]).assets.find((a) => a.name === args[4]);
  fs.writeFileSync(path.join(args[6], asset.name), asset.content);
} else if (area === 'release' && verb === 'upload') {
  const [source, label = ''] = args[3].split('#');
  if (state.brokenUpload) process.exit(1);
  const taken = find(args[2]).assets.some((a) => a.name === path.basename(source));
  if (taken && !args.includes('--clobber')) process.exit(1);
  const id = (state.nextId = (state.nextId ?? 100) + 1);
  find(args[2]).assets.push({ id, name: path.basename(source), label, state: 'uploaded', content: fs.readFileSync(source, 'utf8') });
} else if (area === 'workflow') state.started = args.at(-1);
else process.exit(1);
fs.writeFileSync(file, JSON.stringify(state));
`;

const asset = (id, name, content) => ({ id, name, label: '', state: 'uploaded', content });
const releases = () => [
  { tag_name: 'v1.7.0', draft: true, prerelease: false, assets: [asset(1, INTEL, 'new intel')] },
  {
    tag_name: 'v1.5.0',
    draft: false,
    prerelease: false,
    assets: [asset(2, INTEL, 'old intel'), asset(3, SERVER, 'old arm64')],
  },
];

function setup(state) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'macos-arm64-'));
  const file = path.join(dir, 'state.json');
  fs.writeFileSync(path.join(dir, 'gh'), FAKE_GH, { mode: 0o755 });
  fs.writeFileSync(file, JSON.stringify(state));
  const files = path.join(dir, 'files');
  fs.mkdirSync(files);
  fs.writeFileSync(path.join(files, SERVER), 'new arm64');
  const env = {
    ...process.env,
    PATH: `${dir}${path.delimiter}${process.env.PATH}`,
    TMPDIR: dir,
    FAKE_STATE: file,
    GITHUB_REPOSITORY: 'owner/repo',
  };
  return {
    files,
    run: (...args) =>
      execFileSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8', stdio: 'pipe' }),
    read: () => JSON.parse(fs.readFileSync(file, 'utf8')),
    arm64: () =>
      JSON.parse(fs.readFileSync(file, 'utf8'))
        .releases[0].assets.filter(({ name }) => name.includes('arm64'))
        .map(({ name, label, content }) => ({ name, label, content })),
  };
}

test('a release offers the last arm64 file until its own is attached', () => {
  const { run, arm64, files } = setup({ releases: releases() });
  run('stand-in', 'v1.7.0');
  const label = `${SERVER} (still from v1.5.0)`;
  assert.deepEqual(arm64(), [{ name: SERVER, label, content: 'old arm64' }]);
  run('attach', 'v1.7.0', files);
  const own = [{ name: SERVER, label: '', content: 'new arm64' }];
  assert.deepEqual(arm64(), own);
  // the release's own file stays: neither a stand-in nor a second build replaces it
  fs.writeFileSync(path.join(files, SERVER), 'another build');
  run('stand-in', 'v1.7.0');
  run('attach', 'v1.7.0', files);
  assert.deepEqual(arm64(), own);
});

test('a file built before the Intel one is attached to the draft (#2513)', () => {
  const state = { releases: releases() };
  state.releases[0].assets = [];
  const { run, arm64, files } = setup(state);
  assert.match(run('attach', 'v1.7.0', files), /attached to v1\.7\.0/);
  assert.deepEqual(arm64(), [{ name: SERVER, label: '', content: 'new arm64' }]);
});

test('attach leaves out a file that is no macOS arm64 release file', () => {
  const { run, read, files } = setup({ releases: releases() });
  fs.renameSync(path.join(files, SERVER), path.join(files, 'something-else.txt'));
  assert.match(run('attach', 'v1.7.0', files), /not needed by v1\.7\.0/);
  assert.deepEqual(
    read().releases[0].assets.map(({ name }) => name),
    [INTEL],
  );
});

test('a stand-in upload that broke off does not keep the release a draft', () => {
  const state = { releases: releases() };
  state.releases[0].assets.push({ ...asset(4, SERVER, ''), state: 'starter' });
  const { run, arm64 } = setup(state);
  run('stand-in', 'v1.7.0');
  const label = `${SERVER} (still from v1.5.0)`;
  assert.deepEqual(arm64(), [{ name: SERVER, label, content: 'old arm64' }]);
});

test('a broken upload leaves the stand-in in place', () => {
  const state = { releases: releases(), brokenUpload: true };
  const label = `${SERVER} (still from v1.5.0)`;
  state.releases[0].assets.push({ ...asset(4, SERVER, 'old arm64'), label });
  const { run, arm64, files } = setup(state);
  assert.throws(() => run('attach', 'v1.7.0', files));
  assert.deepEqual(arm64(), [{ name: SERVER, label, content: 'old arm64' }]);
});

test('the schedule starts the build from the tag, and only while a file is missing', () => {
  const waiting = releases();
  waiting[0].draft = false;
  const started = (state) => {
    const { run, read } = setup(state);
    run('retry');
    return read().started;
  };
  assert.equal(started({ releases: waiting, runs: [{ status: 'completed' }] }), 'v1.7.0');
  assert.equal(started({ releases: waiting, runs: [{ status: 'queued' }] }), undefined);
  assert.equal(started({ releases: releases(), runs: [] }), undefined); // v1.7.0 is a draft
});
