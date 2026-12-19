import test from 'node:test';
import assert from 'node:assert/strict';
import { findImportSpecifiers } from './import-specifiers.mjs';
import { checkBaselineCount, findLayerViolations } from './layer-rules.mjs';

const specs = (src) => findImportSpecifiers(src).map((i) => i.specifier);

test('extracts static, type, re-export, side-effect and dynamic imports', () => {
  const src = [
    "import a from './a';",
    "import type { B } from './b';",
    "import { c as d, type E } from './c';",
    "import * as ns from './ns';",
    "export * from './re';",
    "export { x } from './x';",
    "export type { T } from './t';",
    "import './side';",
    "const m = await import('./dyn');",
  ].join('\n');
  assert.deepEqual(specs(src), [
    './a',
    './b',
    './c',
    './ns',
    './re',
    './x',
    './t',
    './side',
    './dyn',
  ]);
});

test('multi-line static and dynamic imports report the specifier line', () => {
  const src =
    "import {\n  a,\n  b,\n} from\n  '../modules/sync';\nconst x = import(\n  '@/modules/sync/Mqtt'\n);";
  assert.deepEqual(
    findImportSpecifiers(src).map((i) => [i.specifier, i.line]),
    [
      ['../modules/sync', 5],
      ['@/modules/sync/Mqtt', 7],
    ],
  );
});

test('comments are ignored, string and template literals do not match', () => {
  const src = [
    "// import a from './line';",
    "/* import b from './block';",
    "import c from './multi'; */",
    'const s = "import d from \'./str\'";',
    "const t = `import('./tpl')`;",
    "const u = 'http://x'; import e from './real';",
  ].join('\n');
  assert.deepEqual(specs(src), ['./real']);
});

test('CRLF line endings keep line numbers and snippets clean', () => {
  const src = "const a = 1;\r\nimport {\r\n  x,\r\n} from './x';\r\n";
  const [imp] = findImportSpecifiers(src);
  assert.equal(imp.line, 4);
  assert.equal(imp.snippet, "} from './x';");
});

test('layer rules see multi-line imports, report once and ignore a trailing slash', () => {
  const f = 'src/games/x/A.tsx';
  const multi = "import {\n  a,\n} from\n  '../../modules/sync/internal';";
  assert.deepEqual(
    findLayerViolations(f, multi).map((v) => [v.rule, v.line]),
    [['moduleDeepImports', 4]],
  );
  const dyn = "const m = import(\n  '@/modules/sync/internal'\n);";
  assert.equal(findLayerViolations(f, dyn).length, 1);
  assert.equal(findLayerViolations(f, "import a from '@/modules/sync/roomKeys/';").length, 0);
  assert.equal(findLayerViolations(f, "import a from '@/modules/sync/internal/';").length, 1);
  const twice = "import a from '@/modules/sync/internal'; export * from '@/modules/sync/internal';";
  assert.equal(findLayerViolations(f, twice).length, 1);
});

test('baseline count: equal and fewer pass, more fails, missing entry fails', () => {
  const entry = { type: 'layerDirection', file: 'f', count: 2 };
  assert.equal(checkBaselineCount(2, entry).ok, true);
  assert.equal(checkBaselineCount(1, entry).ok, true);
  const more = checkBaselineCount(3, entry);
  assert.equal(more.ok, false);
  assert.match(more.message, /3 import\(s\), baseline allows 2/);
  assert.equal(checkBaselineCount(1, undefined).ok, false);
  assert.equal(checkBaselineCount(9, { type: 'layerDirection', file: 'f' }).ok, true);
});

test('a stray backtick does not hide later imports', () => {
  const specs = (src) => findImportSpecifiers(src).map((f) => f.specifier);
  assert.deepEqual(specs("const r = /`/;\nimport a from './a';\n"), ['./a']);
  assert.deepEqual(specs("const t = `\n  import x from './no'\n`;\nimport d from './d';\n"), [
    './d',
  ]);
});
