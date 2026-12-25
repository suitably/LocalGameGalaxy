import test from 'node:test';
import assert from 'node:assert/strict';
import { findRawStorage, isStorageCheckedFile } from './raw-storage.mjs';

test('finds every way to reach the storage globals', () => {
  for (const source of [
    "localStorage.getItem('k');",
    "window.localStorage?.getItem('k');",
    "localStorage['k'];",
    "const ls = window['localStorage'];",
    'const st = globalThis.sessionStorage;',
    'const { localStorage: ls } = window;',
  ]) {
    assert.equal(findRawStorage(source).length, 1, source);
  }
});

test('ignores comments and the safe wrappers', () => {
  assert.deepEqual(findRawStorage('foo(); // was localStorage.getItem'), []);
  assert.deepEqual(findRawStorage(' * uses localStorage'), []);
  assert.deepEqual(findRawStorage("sessionStorageSafe.get('k'); storage.get('k');"), []);
});

test('skips the storage library, tests and test helpers', () => {
  assert.equal(isStorageCheckedFile('src/lib/storage.ts'), false);
  assert.equal(isStorageCheckedFile('src/lib/storageCore.ts'), false);
  assert.equal(isStorageCheckedFile('src/a/b.test.ts'), false);
  assert.equal(isStorageCheckedFile('src/modules/sync/testing/testPhones.ts'), false);
  assert.equal(isStorageCheckedFile('src/games/a/logic/b.ts'), true);
});
