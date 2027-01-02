/** What has to be green before a change is merged and deployed (`ci.yml`, #2611). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');

/** Job id -> its text. The prechecks run without an install, so there is no YAML parser. */
const jobs = Object.fromEntries(
  workflow
    .slice(workflow.indexOf('\njobs:\n'))
    .split(/\n {2}(?=[\w-]+:\n)/)
    .slice(1)
    .map((text) => [text.slice(0, text.indexOf(':')), text]),
);
/** `needs: a`, `needs: [a, b]` or a list with one job per line. */
const needs = (job) => {
  const value = /^ {4}needs:((?: .*)?(?:\n {6}- .*)*)$/m.exec(jobs[job])?.[1] ?? '';
  return value.match(/[a-z][\w-]*/g) ?? [];
};

/** Jobs that may be red, each with its reason. */
const INFORMATIONAL = ['deadcode-ratchet']; // knip may report false positives (#841)

test('the aggregator waits for every job that is not informational', () => {
  const required = Object.keys(jobs).filter(
    (job) => !['ci-ok', 'deploy-cloudflare', ...INFORMATIONAL].includes(job),
  );
  assert.ok(required.length > 5);
  assert.deepEqual(needs('ci-ok').sort(), required.sort());
});

test('nothing is deployed before the aggregator is green', () => {
  assert.ok(needs('deploy-cloudflare').includes('ci-ok'));
});

test('the browser job runs every browser test that needs only the built app and server', () => {
  for (const script of ['smoke', 'offline-host', 'csp', 'app-update']) {
    assert.match(jobs['e2e-smoke'], new RegExp(`run: npm run e2e:${script}$`, 'm'));
  }
  assert.doesNotMatch(jobs['e2e-smoke'], /continue-on-error/);
});

test('each shard of the unit tests runs and hands its coverage to the ratchet', () => {
  const shards = /shard: \[(.*)\]/.exec(jobs.test)?.[1].split(',').map(Number);
  assert.deepEqual(
    shards,
    shards?.map((_, i) => i + 1),
  );
  assert.ok(jobs.test.includes(`--shard=\${{ matrix.shard }}/${shards?.length}\n`));
  assert.deepEqual(needs('coverage-ratchet'), ['test']);
});
