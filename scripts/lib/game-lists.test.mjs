import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findGameLists, isGameListCheckedFile } from './game-lists.mjs';

const ids = new Set(['kniffel', 'qwixx', 'skat']);

describe('game-lists rule', () => {
  it('flags string arrays that name two catalogue ids', () => {
    assert.deepEqual(findGameLists("const A = ['kniffel', 'qwixx'];", ids), [1]);
    assert.deepEqual(findGameLists("const A = [\n  'kniffel',\n  'skat',\n];", ids), [1]);
  });

  it('ignores single ids, object arrays and marked lists', () => {
    assert.deepEqual(findGameLists("const A = ['kniffel', 'other'];", ids), []);
    assert.deepEqual(findGameLists("const A = [{ id: 'kniffel' }, { id: 'qwixx' }];", ids), []);
    assert.deepEqual(findGameLists("// game-list-ok\nconst A = ['kniffel', 'qwixx'];", ids), []);
  });

  it('accepts a trailing comma and rejects strings without commas between them', () => {
    assert.deepEqual(findGameLists("const A = ['kniffel', 'qwixx',];", ids), [1]);
    assert.deepEqual(findGameLists("const A = ['kniffel' 'qwixx'];", ids), []);
  });

  it('stays fast on a long list that does not match', () => {
    const items = "'kniffel', ".repeat(40);
    const started = Date.now();
    assert.deepEqual(findGameLists(`const A = [${items}${' '.repeat(100)}x];`, ids), []);
    assert.ok(Date.now() - started < 500);
  });

  it('checks app code outside the games and the catalogue', () => {
    assert.equal(isGameListCheckedFile('src/features/hub/Hub.tsx'), true);
    assert.equal(isGameListCheckedFile('src/lib/catalog/views.ts'), false);
    assert.equal(isGameListCheckedFile('src/games/kniffel/definition.tsx'), false);
    assert.equal(isGameListCheckedFile('src/features/hub/Hub.test.tsx'), false);
  });
});
