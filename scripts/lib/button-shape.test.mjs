import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUTTON_RADIUS_EXCEPTIONS,
  findReshapedButtons,
  isButtonShapeCheckedFile,
} from './button-shape.mjs';

test('finds a pill radius in every spelling', () => {
  assert.deepEqual(
    findReshapedButtons('<Button sx={{ borderRadius: 999, px: 3 }}>x</Button>'),
    [1],
  );
  assert.deepEqual(findReshapedButtons("<Button sx={{ borderRadius: '50px' }} />"), [1]);
  assert.deepEqual(findReshapedButtons("<Button style={{ borderRadius: '50%' }} />"), [1]);
  assert.deepEqual(findReshapedButtons("<Button sx={{ borderRadius: '2rem' }} />"), [1]);
  assert.deepEqual(
    findReshapedButtons(
      '\n<ToggleButton\n  value="a"\n  sx={pill ? { borderRadius: 999 } : undefined}\n>',
    ),
    [2],
  );
  assert.deepEqual(findReshapedButtons('<ToggleButtonGroup sx={{ borderRadius: 999 }}>'), [1]);
});

test('finds every other radius too, also the 12px of the theme', () => {
  for (const sx of [
    'borderRadius: 2',
    'borderRadius: 3',
    'borderRadius: 5',
    "borderRadius: '12px'",
    'borderRadius: { xs: 2, sm: 3 }',
    'borderRadius: compact ? 2 : 3',
    'borderRadius, px: 1',
    'borderTopLeftRadius: 0',
  ]) {
    assert.deepEqual(findReshapedButtons(`<Button sx={{ ${sx} }} />`), [1], sx);
  }
  assert.deepEqual(findReshapedButtons('<Button sx={[{ borderRadius: 2 }, sx]} />'), [1]);
});

test('names only existing keypads as exceptions, with their exact count', () => {
  for (const [file, count] of Object.entries(BUTTON_RADIUS_EXCEPTIONS)) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    assert.equal(findReshapedButtons(source).length, count, file);
  }
});

test('looks past an arrow function before the style', () => {
  assert.deepEqual(
    findReshapedButtons('<Button onClick={() => go()} sx={{ borderRadius: 999 }}>x</Button>'),
    [1],
  );
});

test('follows a style constant of the file', () => {
  const constant = 'const pillSx = { borderRadius: 999, px: 2 } as const;\n';
  assert.deepEqual(findReshapedButtons(`${constant}<Button sx={pillSx}>x</Button>`), [2]);
  assert.deepEqual(findReshapedButtons(`${constant}<Button sx={{ ...pillSx, mt: 1 }} />`), [2]);
  assert.deepEqual(
    findReshapedButtons(`${constant}<Chip sx={pillSx} />\n<Button sx={{ mt: 1 }} />`),
    [],
  );
});

test('leaves other components, a radius that is only read and comments alone', () => {
  assert.deepEqual(findReshapedButtons('<Chip sx={{ borderRadius: 999 }} />'), []);
  assert.deepEqual(findReshapedButtons("<IconButton sx={{ borderRadius: '50%' }} />"), []);
  assert.deepEqual(findReshapedButtons('<ButtonBase sx={{ borderRadius: 2 }} />'), []);
  assert.deepEqual(
    findReshapedButtons('<Button sx={{ p: (theme) => theme.shape.borderRadius, mt: 1 }} />'),
    [],
  );
  assert.deepEqual(findReshapedButtons('// <Button sx={{ borderRadius: 999 }} />'), []);
  assert.deepEqual(
    findReshapedButtons('<Button startIcon={<Avatar sx={{ width: 24 }} />}>x</Button>'),
    [],
  );
});

test('leaves a round icon inside a button alone, not the button around it', () => {
  const dot = "startIcon={<Box sx={{ borderRadius: '50%' }} />}";
  assert.deepEqual(findReshapedButtons(`<Button ${dot}>x</Button>`), []);
  assert.deepEqual(findReshapedButtons(`<Button ${dot} sx={{ mt: 1 }}>x</Button>`), []);
  assert.deepEqual(
    findReshapedButtons(`<Button ${dot} sx={{ borderRadius: 999 }}>x</Button>`),
    [1],
  );
});

test('applies to src tsx files that are no tests', () => {
  assert.equal(isButtonShapeCheckedFile('src/games/melodiq/A.tsx'), true);
  assert.equal(isButtonShapeCheckedFile('src/games/melodiq/A.test.tsx'), false);
  assert.equal(isButtonShapeCheckedFile('scripts/a.tsx'), false);
});
