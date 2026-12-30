import test from 'node:test';
import assert from 'node:assert/strict';
import { findPillButtons, isButtonShapeCheckedFile } from './button-shape.mjs';

test('finds a pill radius in every spelling', () => {
  assert.deepEqual(findPillButtons('<Button sx={{ borderRadius: 999, px: 3 }}>x</Button>'), [1]);
  assert.deepEqual(findPillButtons("<Button sx={{ borderRadius: '50px' }} />"), [1]);
  assert.deepEqual(findPillButtons("<Button style={{ borderRadius: '50%' }} />"), [1]);
  assert.deepEqual(findPillButtons("<Button sx={{ borderRadius: '2rem' }} />"), [1]);
  assert.deepEqual(
    findPillButtons(
      '\n<ToggleButton\n  value="a"\n  sx={pill ? { borderRadius: 999 } : undefined}\n>',
    ),
    [2],
  );
  assert.deepEqual(findPillButtons('<ToggleButtonGroup sx={{ borderRadius: 999 }}>'), [1]);
});

test('looks past an arrow function before the style', () => {
  assert.deepEqual(
    findPillButtons('<Button onClick={() => go()} sx={{ borderRadius: 999 }}>x</Button>'),
    [1],
  );
});

test('follows a style constant of the file', () => {
  const constant = 'const pillSx = { borderRadius: 999, px: 2 } as const;\n';
  assert.deepEqual(findPillButtons(`${constant}<Button sx={pillSx}>x</Button>`), [2]);
  assert.deepEqual(findPillButtons(`${constant}<Button sx={{ ...pillSx, mt: 1 }} />`), [2]);
  assert.deepEqual(
    findPillButtons(`${constant}<Chip sx={pillSx} />\n<Button sx={{ mt: 1 }} />`),
    [],
  );
});

test('leaves real pills, other radii and comments alone', () => {
  assert.deepEqual(findPillButtons('<Chip sx={{ borderRadius: 999 }} />'), []);
  assert.deepEqual(findPillButtons("<IconButton sx={{ borderRadius: '50%' }} />"), []);
  assert.deepEqual(findPillButtons('<Button sx={{ borderRadius: 3 }} />'), []);
  assert.deepEqual(findPillButtons("<Button sx={{ borderRadius: '12px' }} />"), []);
  assert.deepEqual(findPillButtons('// <Button sx={{ borderRadius: 999 }} />'), []);
  assert.deepEqual(
    findPillButtons('<Button startIcon={<Avatar sx={{ width: 24 }} />}>x</Button>'),
    [],
  );
});

test('leaves a round icon inside a button alone, not the button around it', () => {
  const dot = "startIcon={<Box sx={{ borderRadius: '50%' }} />}";
  assert.deepEqual(findPillButtons(`<Button ${dot}>x</Button>`), []);
  assert.deepEqual(findPillButtons(`<Button ${dot} sx={{ mt: 1 }}>x</Button>`), []);
  assert.deepEqual(findPillButtons(`<Button ${dot} sx={{ borderRadius: 999 }}>x</Button>`), [1]);
});

test('applies to src tsx files that are no tests', () => {
  assert.equal(isButtonShapeCheckedFile('src/games/melodiq/A.tsx'), true);
  assert.equal(isButtonShapeCheckedFile('src/games/melodiq/A.test.tsx'), false);
  assert.equal(isButtonShapeCheckedFile('scripts/a.tsx'), false);
});
