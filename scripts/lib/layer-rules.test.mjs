import test from 'node:test';
import assert from 'node:assert/strict';
import { findLayerViolations } from './layer-rules.mjs';

const rules = (file, src) => findLayerViolations(file, src).map((v) => v.rule);

test('module deep imports: root barrel, /index, declared sub-entry and its /index are allowed', () => {
  const f = 'src/games/x/A.tsx';
  assert.deepEqual(rules(f, "import { a } from '../../modules/sync';"), []);
  assert.deepEqual(rules(f, "import { a } from '@/modules/sync/index';"), []);
  assert.deepEqual(rules(f, "import { a } from '@/modules/sync/roomKeys';"), []);
  assert.deepEqual(rules(f, "import { a } from 'src/modules/audio/latency/index';"), []);
  assert.deepEqual(rules(f, "import { a } from '@/modules/room-game/sealed';"), []);
});

test('module deep imports: undeclared or deeper-than-sub-entry paths are rejected', () => {
  const f = 'src/games/x/A.tsx';
  assert.deepEqual(rules(f, "import { a } from '@/modules/sync/internal/x';"), [
    'moduleDeepImports',
  ]);
  assert.deepEqual(rules(f, "import { a } from '@/modules/audio/latency/deep';"), [
    'moduleDeepImports',
  ]);
  assert.deepEqual(rules(f, "import { a } from '@/modules/room-game/sealed/crypto';"), [
    'moduleDeepImports',
  ]);
  assert.deepEqual(rules(f, "export * from '../../modules/sync/mailbox.ts';"), [
    'moduleDeepImports',
  ]);
});

test('module deep imports: imports inside the same module are allowed', () => {
  assert.deepEqual(rules('src/modules/sync/a.ts', "import { b } from './internal/b';"), []);
  assert.deepEqual(
    rules('src/modules/sync/a/b.ts', "import { c } from '@/modules/sync/internal/c';"),
    [],
  );
});

test('layer direction: every forbidden pair is flagged', () => {
  for (const from of ['lib', 'hooks', 'types']) {
    for (const to of ['modules', 'components', 'context', 'features']) {
      const hit = findLayerViolations(`src/${from}/a.ts`, `import { x } from '@/${to}/y';`);
      assert.ok(
        hit.some((v) => v.rule === 'layerDirection'),
        `${from} -> ${to}`,
      );
    }
  }
  for (const to of ['components', 'context', 'features']) {
    assert.ok(
      rules('src/modules/m/a.ts', `import { x } from '../../${to}/y';`).includes('layerDirection'),
    );
  }
  for (const from of ['components', 'context']) {
    assert.deepEqual(rules(`src/${from}/a.tsx`, "import { x } from '@/features/y';"), [
      'layerDirection',
    ]);
  }
});

test('layer direction: allowed directions and games are not flagged', () => {
  assert.deepEqual(rules('src/components/a.tsx', "import { x } from '@/lib/y';"), []);
  assert.deepEqual(rules('src/components/a.tsx', "import { x } from '@/modules/y';"), []);
  assert.deepEqual(rules('src/features/a.tsx', "import { x } from '@/components/y';"), []);
  assert.deepEqual(rules('src/lib/a.ts', "import { x } from '../games/y';"), []);
  assert.deepEqual(rules('src/lib/a.ts', "import { x } from 'react';"), []);
});

test('layer direction: type-only imports count, tests and comments are skipped', () => {
  assert.deepEqual(rules('src/lib/a.ts', "import type { X } from '../components/y';"), [
    'layerDirection',
  ]);
  assert.deepEqual(rules('src/lib/a.test.ts', "import { X } from '../components/y';"), []);
  assert.deepEqual(rules('src/lib/a.ts', "// import { X } from '../components/y';"), []);
});

test('layer direction: the catalogue entries file is exempt', () => {
  assert.deepEqual(
    rules('src/lib/catalog/entries.ts', "import { p } from '@/features/party/def';"),
    [],
  );
  assert.deepEqual(rules('src/lib/catalog/views.ts', "import { p } from '@/features/party/def';"), [
    'layerDirection',
  ]);
});

test('layer direction: the app shell (src/*.ts) is a forbidden target for lower layers', () => {
  assert.deepEqual(rules('src/lib/a.ts', "import { t } from '../theme';"), ['layerDirection']);
  assert.deepEqual(rules('src/hooks/a.ts', "import { t } from '@/themeTv';"), ['layerDirection']);
  assert.deepEqual(rules('src/modules/m/a.ts', "import { t } from '../../App';"), [
    'layerDirection',
  ]);
  assert.deepEqual(rules('src/features/f/a.tsx', "import { t } from '../../main';"), [
    'layerDirection',
  ]);
  assert.deepEqual(rules('src/lib/a.ts', "import { t } from './themeTokens';"), []);
  assert.deepEqual(rules('src/lib/a.ts', "import { t } from '../lib/theme/x';"), []);
});

test('layer direction: no layer imports the app shell', () => {
  assert.equal(rules('src/components/a.tsx', "import { App } from '../App';").length, 1);
  assert.equal(rules('src/context/a.tsx', "import { App } from '../App';").length, 1);
  assert.equal(rules('src/games/g/a.tsx', "import { App } from '../../App';").length, 1);
  assert.deepEqual(rules('src/games/g/a.tsx', "import { t } from '../../lib/themeTv';"), []);
});

test('layer direction: header core leaf files are allowed targets, other context files are not', () => {
  const f = 'src/modules/m/a.ts';
  assert.deepEqual(rules(f, "import { h } from '../../context/headerLayoutContextCore';"), []);
  assert.deepEqual(rules(f, "import { h } from '@/context/titleContextCore';"), []);
  assert.deepEqual(rules(f, "import { h } from '../../context/LayoutContext';"), [
    'layerDirection',
  ]);
  assert.deepEqual(
    rules('src/lib/a.ts', "import { h } from '../context/headerLayoutContextCore';"),
    [],
  );
});

test('layer direction: the UI primitives are allowed targets for every layer', () => {
  for (const name of ['ConfirmDialog', 'DialogTitleBar', 'EmptyState', 'LoadingState']) {
    const src = `import { x } from '@/components/common/${name}';`;
    assert.deepEqual(rules('src/modules/m/a.tsx', src), [], name);
    assert.deepEqual(rules('src/lib/a.ts', src), [], name);
  }
  assert.deepEqual(
    rules('src/modules/m/a.tsx', "import { x } from '@/components/common/InfoDialog';"),
    ['layerDirection'],
  );
});

test('layer direction: a UI primitive stays a leaf file', () => {
  const f = 'src/components/common/LoadingState.tsx';
  const ok = [
    "import React from 'react';",
    "import { Box } from '@mui/material';",
    "import { useTranslation } from 'react-i18next';",
    "import { safeBottom } from '../../lib/safeArea';",
    "import { DialogTitleBar } from './DialogTitleBar';",
  ].join('\n');
  assert.deepEqual(rules(f, ok), []);
  for (const bad of [
    "import { x } from '../../modules/sync';",
    "import { x } from './InfoDialog';",
    "import { x } from '../../hooks/useBreakpoint';",
    "import mqtt from 'mqtt';",
  ]) {
    assert.deepEqual(rules(f, bad), ['layerDirection'], bad);
  }
});
