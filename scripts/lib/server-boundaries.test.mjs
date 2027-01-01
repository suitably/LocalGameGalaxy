import test from 'node:test';
import assert from 'node:assert/strict';
import { findServerBoundaryViolations, isServerSource } from './server-boundaries.mjs';
import { buildImportGraph, findCycles } from './import-cycles.mjs';

const CORE = 'server/src/core/discovery/settings.ts';
const SHARE = 'server/src/plugins/share/process/tasks.ts';
const targets = (source, file) => findServerBoundaryViolations(file, source).map((v) => v.target);

test('the core imports no plugin, neither its code, its types nor its entry file', () => {
  assert.deepEqual(targets("import { a } from '../../plugins/share/lan';", CORE), [
    'server/src/plugins/share/lan',
  ]);
  assert.deepEqual(targets("import type { A } from '../../plugins/share';", CORE), [
    'server/src/plugins/share',
  ]);
  assert.deepEqual(targets("type A = import('../../plugins/share/store').A;", CORE), [
    'server/src/plugins/share/store',
  ]);
  assert.deepEqual(targets("import { a } from '../../plugins/melodiq/api';", CORE), [
    'server/src/plugins/melodiq/api',
  ]);
  for (const file of ['server/src/index.ts', 'server/src/config.ts']) {
    assert.equal(targets("import { a } from './plugins/melodiq/a';", file).length, 1, file);
  }
  assert.equal(targets("import { a } from '../plugins/notes';", 'server/src/utils/a.ts').length, 1);
});

test('the wiring may import plugins', () => {
  for (const file of ['server/src/core/app.ts', 'server/src/core/pluginLoader.ts']) {
    assert.deepEqual(targets("import { a } from '../plugins/melodiq/services/scanner';", file), []);
  }
});

test('a plugin imports another one only through its entry file', () => {
  assert.deepEqual(targets("import { a } from '../../melodiq/services/scanner';", SHARE), [
    'server/src/plugins/melodiq/services/scanner',
  ]);
  assert.deepEqual(targets("import { a } from '../../melodiq';", SHARE), [
    'server/src/plugins/melodiq',
  ]);
  assert.deepEqual(targets("import { a } from '../../melodiq/routes/api';", SHARE), [
    'server/src/plugins/melodiq/routes/api',
  ]);
  assert.deepEqual(targets("import { a } from '../../melodiq/api';", SHARE), []);
});

test('a path written the long way round is found as well', () => {
  assert.deepEqual(
    targets("import { a } from '../../../plugins/melodiq/services/scanner';", SHARE),
    ['server/src/plugins/melodiq/services/scanner'],
  );
  assert.deepEqual(targets("import { a } from '../../../plugins/share/store';", SHARE), []);
});

test('accepts the own plugin, the core, packages and comments', () => {
  const source = [
    "import fs from 'node:fs';",
    "import { Hono } from 'hono';",
    "import { a } from '../store';",
    "import { b } from '../../../core/stateDir';",
    "// import { c } from '../../melodiq/services/scanner';",
  ].join('\n');
  assert.deepEqual(targets(source, SHARE), []);
});

test('counts every import and names its line', () => {
  const source = "import { a } from '../../melodiq/a';\n\nimport { b } from '../../melodiq/b';\n";
  assert.deepEqual(
    findServerBoundaryViolations(SHARE, source).map((v) => v.line),
    [1, 3],
  );
});

test('looks at the server sources only', () => {
  assert.equal(isServerSource('server/src/core/app.ts'), true);
  assert.equal(isServerSource('server/src/core/app.test.ts'), false);
  assert.equal(isServerSource('server/test/app.test.js'), false);
  assert.equal(isServerSource('src/lib/a.ts'), false);
});

test('the cycle check follows imports between server files', () => {
  const graph = buildImportGraph(
    new Map([
      ['server/src/core/a.ts', "import { b } from '../plugins/share';"],
      ['server/src/plugins/share/index.ts', "import { a } from '../../core/a';"],
      ['server/src/core/types.ts', "import type { b } from '../plugins/share';"],
    ]),
  );
  assert.deepEqual(findCycles(graph), [
    ['server/src/core/a.ts', 'server/src/plugins/share/index.ts'],
  ]);
});
