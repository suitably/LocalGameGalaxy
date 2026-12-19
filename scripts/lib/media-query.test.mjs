import test from 'node:test';
import assert from 'node:assert/strict';
import { countRawMediaQueries, isMediaQueryCheckedFile } from './media-query.mjs';

test('counts useMediaQuery calls in every spelling', () => {
  assert.equal(countRawMediaQueries("const a = useMediaQuery('(pointer: coarse)');"), 1);
  assert.equal(
    countRawMediaQueries(
      'const a = useMediaQuery(theme.breakpoints.up("lg"));\nconst b = useMediaQuery (q);',
    ),
    2,
  );
});

test('ignores imports, comments and look-alikes', () => {
  assert.equal(countRawMediaQueries("import { useMediaQuery } from '@mui/material';"), 0);
  assert.equal(countRawMediaQueries('// useMediaQuery(x)\n/* useMediaQuery(y) */'), 0);
  assert.equal(countRawMediaQueries('const a = useMediaQueryX(1); useIsPhone();'), 0);
});

test('applies to src ts/tsx outside hooks and tests', () => {
  assert.equal(isMediaQueryCheckedFile('src/games/qwixx/QwixxRow.tsx'), true);
  assert.equal(isMediaQueryCheckedFile('src/modules/x/useY.ts'), true);
  assert.equal(isMediaQueryCheckedFile('src/hooks/useBreakpoint.ts'), false);
  assert.equal(isMediaQueryCheckedFile('src/games/a/B.test.tsx'), false);
  assert.equal(isMediaQueryCheckedFile('scripts/x.ts'), false);
});
