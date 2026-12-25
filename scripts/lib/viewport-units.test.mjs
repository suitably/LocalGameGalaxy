import test from 'node:test';
import assert from 'node:assert/strict';
import { count100vh } from './viewport-units.mjs';

test('100vh: counts plain and calc uses; ignores dvh and comments', () => {
  assert.equal(count100vh("height: '100vh', minHeight: 'calc(100vh - 8px)'"), 2);
  assert.equal(count100vh("height: '100dvh'"), 0);
  assert.equal(count100vh("// height: '100vh'\n/* 100vh */"), 0);
});

test('a "/*" inside a string hides nothing; a trailing comment is no use', () => {
  assert.equal(count100vh("const a = 'image/*';\nconst h = '100vh';\n/** doc */"), 1);
  assert.equal(count100vh("const h = '100dvh'; // not 100vh"), 0);
});
