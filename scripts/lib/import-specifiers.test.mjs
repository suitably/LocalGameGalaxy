import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

test('dynamic import inside a template expression is found, nesting works', () => {
  assert.deepEqual(specs("const s = `${(await import('../games/x')).d}`;"), ['../games/x']);
  assert.deepEqual(
    specs("const s = `a ${ b ? `c ${ import('./d') }` : 'e' } f`;\nimport z from './z';"),
    ['./d', './z'],
  );
  assert.deepEqual(specs("const s = `${ {a: 1}.a } import('./no') ${ import('./yes') }`;"), [
    './yes',
  ]);
  assert.deepEqual(specs("const s = `${ '}' + \"`\" }`;\nimport q from './q';"), ['./q']);
});

test('regex literals do not open comments or strings', () => {
  assert.deepEqual(specs("const r = /\\/*/;\nimport a from './a';\nimport b from './b';"), [
    './a',
    './b',
  ]);
  assert.deepEqual(specs("const r = /https?:\\/\\//; const m = import('./m');"), ['./m']);
  assert.deepEqual(specs("const r = /[/]'\"`/g; import a from './a';"), ['./a']);
  assert.deepEqual(specs("const r = x.replace(/\\/\\//g, ''); import a from './a';"), ['./a']);
  assert.deepEqual(specs("if (x) return /`/.test(y);\nimport a from './a';"), ['./a']);
  assert.deepEqual(specs("const r = /import 'no'/; import a from './a';"), ['./a']);
});

test('division and JSX closing tags are not regex literals', () => {
  assert.deepEqual(specs("const a = x / 2; const b = y / 3; const m = import('./m');"), ['./m']);
  assert.deepEqual(specs("const a = (x) / 2; const m = import('./m'); // c / d"), ['./m']);
  assert.deepEqual(specs("const j = <div><b>x</b></div>;\nimport a from './a';"), ['./a']);
  assert.deepEqual(specs("const j = <p>it's</p>; const k = <i>`</i>;\nimport a from './a';"), [
    './a',
  ]);
});

test('JSX text apostrophe does not hide later imports', () => {
  assert.deepEqual(specs("const j = <p>don't</p>;\nimport a from './a';\nimport b from './b';"), [
    './a',
    './b',
  ]);
});

test('template-literal specifier: plain is reported, interpolated is ignored', () => {
  assert.deepEqual(specs('const m = import(`./a`);'), ['./a']);
  assert.deepEqual(specs('const m = import(`./a/${name}`); import(`${x}`);'), []);
});

test('lines, snippets, comments and special forms still work', () => {
  const src = [
    "import /* c */ a from /* d */ './a';",
    "import.meta.glob('./no');",
    "export * as ns from './ns';",
    "import j from './j.json' with { type: 'json' };",
    "import './side';",
  ].join('\n');
  const found = findImportSpecifiers(src);
  assert.deepEqual(
    found.map((f) => [f.specifier, f.line]),
    [
      ['./a', 1],
      ['./ns', 3],
      ['./j.json', 4],
      ['./side', 5],
    ],
  );
  assert.equal(found[1].snippet, "export * as ns from './ns';");
});

test('performance smoke: 5000 lines scan quickly', () => {
  const line = "const x = foo(a, b) / 2; const s = `v ${a + b}`; // import('./no')\n";
  const src = "import a from './a';\n" + line.repeat(5000);
  const t = performance.now();
  assert.deepEqual(specs(src), ['./a']);
  assert.ok(performance.now() - t < 500);
});

test('regression corpus: every specifier of a simple reference is also found', () => {
  const REF =
    /^\s*(?:import|export)\b[^'"\n]*\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm;
  const root = fileURLToPath(new URL('../../src', import.meta.url));
  const files = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name)) files.push(p);
    }
  };
  walk(root);
  let scanned = 0;
  let extracted = 0;
  let reference = 0;
  const bad = [];
  for (const f of files) {
    let source;
    try {
      source = readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    scanned++;
    const got = specs(source);
    extracted += got.length;
    const want = [...source.matchAll(REF)].map((m) => m[1] ?? m[2]);
    reference += want.length;
    const pool = [...got];
    const missing = want.filter((w) => {
      const k = pool.indexOf(w);
      if (k === -1) return true;
      pool.splice(k, 1);
      return false;
    });
    if (missing.length) bad.push(`${f}: ${missing.join(', ')}`);
  }
  console.log(`corpus: ${scanned} files, extractor ${extracted}, reference ${reference}`);
  assert.deepEqual(bad, []);
});

test('a division after } or ++ does not hide a dynamic import on the same line', () => {
  const specs = (src) => findImportSpecifiers(src).map((f) => f.specifier);
  assert.deepEqual(specs("const t = {} / 2; import('./y1');"), ['./y1']);
  assert.deepEqual(specs("x = a++ / 2; foo(import('./d2'), 1 / 2);"), ['./d2']);
});
