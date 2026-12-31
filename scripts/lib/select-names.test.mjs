import test from 'node:test';
import assert from 'node:assert/strict';
import { findUnnamedSelects, isSelectNameCheckedFile } from './select-names.mjs';

test('finds a label that is only drawn next to its dropdown (#2432)', () => {
  const source = `<FormControl>
  <InputLabel>{t('a')}</InputLabel>
  <Select
    value={v}
    label={t('a')}
    onChange={(e) => set(e.target.value)}
  >
  </Select>
</FormControl>`;
  assert.deepEqual(findUnnamedSelects(source), [2, 3]);
});

test('finds either half of the connection missing', () => {
  assert.deepEqual(
    findUnnamedSelects('<InputLabel id={a}>x</InputLabel>\n<Select value={v}>'),
    [2],
  );
  assert.deepEqual(findUnnamedSelects('<InputLabel>x</InputLabel>\n<Select labelId={a}>'), [1]);
  assert.deepEqual(findUnnamedSelects('<Select labelId="" value={v} />'), [1]);
});

test('accepts a connected label, an aria-label and a spread', () => {
  for (const source of [
    '<InputLabel id={a}>x</InputLabel><Select labelId={a} value={v}>',
    '<InputLabel id="a">x</InputLabel><Select onChange={() => a > b} labelId="a">',
    '<InputLabel htmlFor="a">x</InputLabel>',
    "<Select value={v} inputProps={{ 'aria-label': k('part', { no: i + 1 }) }}>",
    '<Select {...props}>',
    '<Select<string> labelId={a}>',
  ]) {
    assert.deepEqual(findUnnamedSelects(source), [], source);
  }
});

test('an aria-label of something inside the dropdown does not name it', () => {
  assert.deepEqual(
    findUnnamedSelects('<Select renderValue={() => <Chip aria-label="x" />} value={v}>'),
    [1],
  );
  assert.deepEqual(findUnnamedSelects('<Select inputProps={{ tabIndex: 0 }}>'), [1]);
  assert.deepEqual(findUnnamedSelects('<Select<string> value={v}>'), [1]);
});

test('an aria attribute MUI does not hand to the dropdown does not name it', () => {
  for (const source of [
    '<Select aria-label={a} value={v}>',
    '<Select aria-labelledby="a" value={v}>',
    "<Select inputProps={{ 'aria-labelledby': a }} value={v}>",
  ]) {
    assert.deepEqual(findUnnamedSelects(source), [1], source);
  }
});

test('leaves other components and comments alone', () => {
  assert.deepEqual(findUnnamedSelects('<SelectAll /><TextField select label="x" />'), []);
  assert.deepEqual(findUnnamedSelects('// <Select value={v}>'), []);
});

test('applies to src tsx files that are no tests', () => {
  assert.equal(isSelectNameCheckedFile('src/games/melodiq/A.tsx'), true);
  assert.equal(isSelectNameCheckedFile('src/games/melodiq/A.test.tsx'), false);
  assert.equal(isSelectNameCheckedFile('scripts/a.tsx'), false);
});
