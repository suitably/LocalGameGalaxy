import test from 'node:test';
import assert from 'node:assert/strict';
import { countVhUnits } from './viewport-units.mjs';

test('vh: counts plain and calc uses; ignores dvh and comments', () => {
  assert.equal(countVhUnits("height: '100vh', minHeight: 'calc(100vh - 8px)'"), 2);
  assert.equal(countVhUnits("height: '100dvh'"), 0);
  assert.equal(countVhUnits("// height: '100vh'\n/* 100vh */"), 0);
});

test('vh: counts every size, not only 100vh', () => {
  assert.equal(countVhUnits("maxHeight: '85vh', xs: '30vh', minWidth: '177.78vh', top: '.5vh'"), 4);
  assert.equal(countVhUnits("'min(85dvh, 50svh, 50lvh)' + '10vw'"), 0);
});

test('a "/*" inside a string hides nothing; a trailing comment is no use', () => {
  assert.equal(countVhUnits("const a = 'image/*';\nconst h = '100vh';\n/** doc */"), 1);
  assert.equal(countVhUnits("const h = '100dvh'; // not 100vh"), 0);
});
