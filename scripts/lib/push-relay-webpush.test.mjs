import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COPY, SOURCE, isCurrent, relayCopy } from './push-relay-webpush.mjs';

const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const OWN = '\n// ─── END OF GENERATED CODE ─── own part\nexport const own = 1;\n';

test("the relay's webpush.ts starts with the written copy of the app worker's file", () => {
  assert.ok(isCurrent(read(SOURCE), read(COPY)), 'run `npm run sync:push-relay`');
});

test('a changed line counts as a difference, Windows line ends do not', () => {
  const source = 'export const a = 1;\n';
  const copy = relayCopy(source, OWN);
  const crlf = (text) => text.replace(/\n/g, '\r\n');
  assert.ok(isCurrent(source, copy));
  assert.ok(isCurrent(crlf(source), crlf(copy)));
  assert.ok(!isCurrent(source, copy.replace('a = 1', 'a = 2')));
  assert.ok(!isCurrent(source.replace('a = 1', 'a = 2'), copy));
});

test('a source that imports something cannot be copied: the relay folder stands alone', () => {
  for (const line of [
    "import { a } from './a';",
    "import {\n  a,\n} from './a';",
    "import './a';",
    "export { a } from './a';",
    "export * from './a';",
  ])
    assert.throws(() => relayCopy(`/** Doc */\n${line}\n`, OWN), /must not import/, line);
  const plain = "export const a = 1;\nconst from = 'x';\n";
  assert.ok(relayCopy(plain, `old${OWN}`).endsWith(plain + OWN));
});

test("a lost end line stops the script before it overwrites the relay's own code", () => {
  assert.throws(() => relayCopy('export const a = 1;\n', 'own code'), /END OF GENERATED CODE/);
});

test('clones of the relay get every source their worker needs', () => {
  const relay = 'server/cloudflare-push-relay';
  const sync = read(`${relay}/.github/workflows/sync-upstream.yml`);
  const sources = fs
    .readdirSync(new URL(`../../${relay}/`, import.meta.url))
    .filter((file) => file.endsWith('.ts'));
  // Existing clones run the workflow they were created with: it fetches exactly these two.
  assert.deepEqual(sources.sort(), ['webpush.ts', 'worker.ts']);
  for (const file of sources) assert.ok(sync.includes(`$BASE_URL/${file}`), file);
});
