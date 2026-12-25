import test from 'node:test';
import assert from 'node:assert/strict';
import { criticalViolations } from './critical-violations.mjs';

const RULES = {
  crossGameImports: { file: 'a.ts', currentGame: 'a', targetGame: 'b' },
  rawStorage: { file: 'a.ts', snippet: 'x' },
  nativeDialogs: { file: 'a.ts', snippet: 'x' },
  trackedServerMedia: 'server/music/a.mp3',
  appBarInGames: { file: 'a.tsx' },
  headerHiddenCalls: { file: 'a.ts', line: 1 },
  gameLists: { file: 'a.ts', line: 1 },
  importCycles: { files: ['a.ts', 'b.ts'], chain: ['a.ts', 'b.ts', 'a.ts'] },
  sharedImportsGames: { file: 'a.ts', line: 1, snippet: 'x' },
  layerDirection: { file: 'a.ts', line: 1, snippet: 'x' },
  moduleDeepImports: { file: 'a.ts', line: 1, snippet: 'x' },
  aFutureRule: { file: 'a.ts', line: 1, snippet: 'x' },
};

test('one violation of any rule fails the gate', () => {
  for (const [type, hit] of Object.entries(RULES)) {
    const found = criticalViolations({ [type]: [hit], largeComponents: [] });
    assert.equal(found.length, 1, type);
    assert.equal(found[0].type, type);
    assert.ok(found[0].file, type);
    assert.ok(found[0].detail, type);
  }
});

test('oversized components only warn', () => {
  assert.deepEqual(criticalViolations({ largeComponents: [{ file: 'a.tsx' }] }), []);
});
