#!/usr/bin/env node
/**
 * Release files for macOS arm64, which come later than the rest of a release (#2297).
 *
 *   stand-in <tag>      fills the gap with the last earlier release's files (release.yml)
 *   attach <tag> <dir>  puts the new files from <dir> into the release (macos-arm64.yml)
 *   retry               starts macos-arm64.yml again while the newest release waits for files
 *
 * Needs the GitHub CLI with GH_TOKEN and GITHUB_REPOSITORY.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  attachableFiles,
  newestRelease,
  pendingFiles,
  standInLabel,
  standInsFor,
} from './lib/macos-arm64.mjs';

const WORKFLOW = 'macos-arm64.yml';
const REPO = process.env.GITHUB_REPOSITORY;

const gh = (...args) =>
  execFileSync('gh', args, {
    encoding: 'utf8',
    env: { ...process.env, GH_REPO: REPO },
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
const api = (route, ...args) => gh('api', `repos/${REPO}/${route}`, ...args);
const deleteAsset = ({ id }) => api(`releases/assets/${id}`, '--method', 'DELETE');

/** Lists drafts too when the token may write; "release by tag" never finds a draft. */
const listReleases = () => JSON.parse(api('releases?per_page=100'));

function findRelease(releases, tag) {
  const release = releases.find(({ tag_name }) => tag_name === tag);
  if (!release) throw new Error(`no release ${tag}`);
  return release;
}

function addStandIns(tag) {
  const releases = listReleases();
  const release = findRelease(releases, tag);
  for (const { file, from } of standInsFor(release, releases)) {
    if (!from) {
      console.log(`::warning::${file}: no earlier release has it, ${tag} starts without it.`);
      continue;
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stand-in-'));
    gh('release', 'download', from, '--pattern', file, '--dir', dir);
    // an upload that broke off in an earlier attempt still holds the name
    const broken = release.assets.find(({ name, state }) => name === file && state !== 'uploaded');
    if (broken) deleteAsset(broken);
    try {
      gh('release', 'upload', tag, `${path.join(dir, file)}#${standInLabel(file, from)}`);
    } catch (error) {
      // the build may have attached its file in the meantime
      if (pendingFiles(findRelease(listReleases(), tag)).includes(file)) throw error;
    }
    console.log(`${file}: ${tag} offers the one of ${from} for now.`);
  }
}

/**
 * Uploads under another name first and swaps then: `gh release upload --clobber` deletes the old
 * file before it uploads, and a broken upload would leave the download link without a file.
 */
function replaceFile(tag, source) {
  const file = path.basename(source);
  const staged = `new-${file}`;
  const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'attach-')), staged);
  fs.copyFileSync(source, copy);
  gh('release', 'upload', tag, copy, '--clobber');
  const { assets } = findRelease(listReleases(), tag);
  const find = (name) => assets.find((asset) => asset.name === name);
  if (find(file)) deleteAsset(find(file));
  const fields = ['-f', `name=${file}`, '-f', 'label='];
  api(`releases/assets/${find(staged).id}`, '--method', 'PATCH', ...fields);
}

function attach(tag, dir) {
  const attachable = attachableFiles(findRelease(listReleases(), tag));
  for (const file of fs.readdirSync(dir)) {
    if (attachable.includes(file)) replaceFile(tag, path.join(dir, file));
    console.log(`${file}: ${attachable.includes(file) ? 'attached to' : 'not needed by'} ${tag}`);
  }
}

function retry() {
  const release = newestRelease(listReleases());
  const pending = release ? pendingFiles(release) : [];
  if (pending.length === 0) return console.log('No release waits for macOS arm64 files.');
  const tag = release.tag_name;
  const { workflow_runs: runs } = JSON.parse(
    api(`actions/workflows/${WORKFLOW}/runs?branch=${tag}&per_page=20`),
  );
  if (runs.some(({ status }) => status !== 'completed'))
    return console.log(`${tag} waits for ${pending.join(', ')}; a run is under way.`);
  gh('workflow', 'run', WORKFLOW, '--ref', tag);
  console.log(`${tag} waits for ${pending.join(', ')}; started ${WORKFLOW}.`);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'stand-in' && args.length === 1) addStandIns(args[0]);
else if (command === 'attach' && args.length === 2) attach(args[0], args[1]);
else if (command === 'retry' && args.length === 0) retry();
else {
  console.error('Usage: macos-arm64.mjs stand-in <tag> | attach <tag> <dir> | retry');
  process.exit(2);
}
