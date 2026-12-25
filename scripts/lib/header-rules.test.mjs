import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countAppBarImports,
  countBackIconImports,
  findSetHeaderHiddenUses,
  findUnlabeledIconButtons,
  isAppBarCheckedFile,
  isBackIconCheckedFile,
  isSetHeaderHiddenAllowed,
} from './header-rules.mjs';

test('AppBar: detects named, aliased, multi-line and path imports; ignores comments and others', () => {
  assert.equal(countAppBarImports("import { AppBar } from '@mui/material';"), 1);
  assert.equal(
    countAppBarImports("import { Box, AppBar as Bar, Toolbar } from '@mui/material';"),
    1,
  );
  assert.equal(countAppBarImports("import {\n  Box,\n  AppBar,\n} from '@mui/material';"), 1);
  assert.equal(countAppBarImports("import AppBar from '@mui/material/AppBar';"), 1);
  assert.equal(countAppBarImports("import { Box, Toolbar } from '@mui/material';"), 0);
  assert.equal(countAppBarImports("import Box from '@mui/material/Box';"), 0);
  assert.equal(countAppBarImports("// import { AppBar } from '@mui/material';"), 0);
  assert.equal(countAppBarImports("import { AppBarLike } from './x';"), 0);
});

test('AppBar rule applies to non-test files under src/games only', () => {
  assert.equal(isAppBarCheckedFile('src/games/a/B.tsx'), true);
  assert.equal(isAppBarCheckedFile('src/games/a/B.test.tsx'), false);
  assert.equal(isAppBarCheckedFile('src/components/Layout/GlobalHeader.tsx'), false);
});

test('setHeaderHidden: finds every mention, skips comments and similarly named identifiers', () => {
  assert.deepEqual(findSetHeaderHiddenUses('a();\nsetHeaderHidden(true);'), [2]);
  assert.deepEqual(findSetHeaderHiddenUses('layout.setHeaderHidden(false)'), [1]);
  assert.deepEqual(findSetHeaderHiddenUses('setHeaderHidden?.(x)'), [1]);
  assert.deepEqual(findSetHeaderHiddenUses('// setHeaderHidden(true)'), []);
  assert.deepEqual(findSetHeaderHiddenUses('/* setHeaderHidden(true) */'), []);
  assert.deepEqual(
    findSetHeaderHiddenUses('const { setHeaderHidden: hide } = useHeaderLayout();'),
    [1],
  );
  assert.deepEqual(findSetHeaderHiddenUses('const f = layout.setHeaderHidden; f(true)'), [1]);
  assert.deepEqual(findSetHeaderHiddenUses("layout['setHeaderHidden'](true)"), [1]);
  assert.deepEqual(findSetHeaderHiddenUses('setHeaderHiddenState(x)'), []);
});

test('setHeaderHidden allowlist: immersive hook, context files and tests', () => {
  assert.equal(isSetHeaderHiddenAllowed('src/games/melodiq-notes/stage/useImmersive.ts'), true);
  assert.equal(isSetHeaderHiddenAllowed('src/context/HeaderLayoutContext.tsx'), true);
  assert.equal(isSetHeaderHiddenAllowed('src/context/LayoutContext.test.tsx'), true);
  assert.equal(isSetHeaderHiddenAllowed('src/games/wordle/WordleGame.tsx'), false);
});

test('back icons: counts one per import for every variant, ignores other icons', () => {
  assert.equal(countBackIconImports("import A from '@mui/icons-material/ArrowBackRounded';"), 1);
  assert.equal(countBackIconImports("import A from '@mui/icons-material/ArrowBack';"), 1);
  assert.equal(
    countBackIconImports("import A from '@mui/icons-material/ArrowBackIosNewRounded';"),
    1,
  );
  assert.equal(countBackIconImports("import A from '@mui/icons-material/ChevronLeftRounded';"), 1);
  assert.equal(countBackIconImports("import A from '@mui/icons-material/KeyboardBackspace';"), 1);
  assert.equal(
    countBackIconImports(
      "import { ArrowBack, ChevronLeft as L, Close } from '@mui/icons-material';",
    ),
    2,
  );
  assert.equal(
    countBackIconImports("import { default as X } from '@mui/icons-material/ArrowBackIosRounded';"),
    1,
  );
  assert.equal(countBackIconImports("import A from '@mui/icons-material/ArrowForwardRounded';"), 0);
  assert.equal(countBackIconImports("import A from '@mui/icons-material/ChevronRight';"), 0);
  assert.equal(countBackIconImports("// import A from '@mui/icons-material/ArrowBack';"), 0);
  const twice = "import A from '@mui/icons-material/ArrowBack';\nconst x = <A />; const y = <A />;";
  assert.equal(countBackIconImports(twice), 1);
});

test('back icon rule scope: games and components, not Layout or tests', () => {
  assert.equal(isBackIconCheckedFile('src/games/x/Y.tsx'), true);
  assert.equal(isBackIconCheckedFile('src/components/common/Z.ts'), true);
  assert.equal(isBackIconCheckedFile('src/components/Layout/GlobalHeader.tsx'), false);
  assert.equal(isBackIconCheckedFile('src/components/common/Z.test.tsx'), false);
  assert.equal(isBackIconCheckedFile('src/modules/audio/A.tsx'), false);
});

test('IconButton: flags unnamed buttons, accepts aria-label, title, spread and Tooltip wrapping', () => {
  assert.deepEqual(findUnlabeledIconButtons('<IconButton onClick={f}><X /></IconButton>'), [1]);
  assert.deepEqual(
    findUnlabeledIconButtons('a\n<IconButton\n  size="small"\n>\n<X/></IconButton>'),
    [2],
  );
  assert.deepEqual(findUnlabeledIconButtons('<IconButton aria-label="x"><X /></IconButton>'), []);
  assert.deepEqual(
    findUnlabeledIconButtons('<IconButton aria-label={t(a)}><X /></IconButton>'),
    [],
  );
  assert.deepEqual(
    findUnlabeledIconButtons('<IconButton aria-labelledby="h"><X /></IconButton>'),
    [],
  );
  assert.deepEqual(findUnlabeledIconButtons('<IconButton {...props}><X /></IconButton>'), []);
  assert.deepEqual(findUnlabeledIconButtons('<IconButton title="x"><X /></IconButton>'), []);
  assert.deepEqual(
    findUnlabeledIconButtons(
      '<Tooltip title="x"><span><IconButton onClick={f}><X /></IconButton></span></Tooltip>',
    ),
    [],
  );
  // Tooltip already closed: the later button is unnamed again.
  assert.deepEqual(
    findUnlabeledIconButtons(
      '<Tooltip title="x"><IconButton aria-label="a"/></Tooltip>\n<IconButton onClick={f}/>',
    ),
    [2],
  );
  // `=>` and `>` inside attribute expressions must not end the tag early.
  assert.deepEqual(
    findUnlabeledIconButtons(
      '<IconButton onClick={() => a > b} aria-label="ok"><X /></IconButton>',
    ),
    [],
  );
  assert.deepEqual(findUnlabeledIconButtons('<IconButtonGroup><X /></IconButtonGroup>'), []);
  assert.deepEqual(findUnlabeledIconButtons('// <IconButton onClick={f}>'), []);
});

test('IconButton: a nested spread or an empty name does not count, local aliases are checked', () => {
  for (const source of [
    '<IconButton sx={{ ...base }} onClick={() => log({ ...s })}><X /></IconButton>',
    '<IconButton style={{ ...s }} />',
    '<IconButton title=""><X /></IconButton>',
    "<IconButton aria-label=''><X /></IconButton>",
    '<IconButton icon={<X title="x" />} />',
    "import { IconButton as IB } from '@mui/material'; <IB><X /></IB>",
    'const Round = styled(IconButton)({}); <Round><X /></Round>',
  ]) {
    assert.deepEqual(findUnlabeledIconButtons(source), [1], source);
  }
  assert.deepEqual(findUnlabeledIconButtons('<IconButton sx={{ ...base }} {...props} />'), []);
  assert.deepEqual(findUnlabeledIconButtons('<IconButton sx={{ m: 1 }} { ...props} />'), []);
});

test('a "/*" inside a string does not hide the code up to the next comment', () => {
  const source = [
    '<Route path="settings/*" />',
    '<input type="file" accept="image/*" />',
    '<IconButton onClick={() => setHeaderHidden(true)}><X /></IconButton>',
    '/** A later block comment. */',
  ].join('\n');
  assert.deepEqual(findUnlabeledIconButtons(source), [3]);
  assert.deepEqual(findSetHeaderHiddenUses(source), [3]);
});

test('trailing comments are ignored, URLs in JSX text are not', () => {
  assert.deepEqual(findSetHeaderHiddenUses('a(); // setHeaderHidden(true)'), []);
  assert.deepEqual(findSetHeaderHiddenUses('<p>https://x.test {setHeaderHidden(true)}</p>'), [1]);
});
