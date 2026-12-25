import test from 'node:test';
import assert from 'node:assert/strict';
import { countLines } from './line-count.mjs';

test('a final newline does not count as a line', () => {
  assert.equal(countLines('a\n'.repeat(250)), 250);
  assert.equal(countLines(`${'a\n'.repeat(249)}a`), 250);
  assert.equal(countLines('a\n\n'), 2);
  assert.equal(countLines(''), 0);
});
