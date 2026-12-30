// @vitest-environment happy-dom
/** Avatars and the X of a chip on light surfaces (DESIGN.md §2, #2368). */
import { Avatar, Chip } from '@mui/material';
import { afterEach, describe, expect, it } from 'vitest';
import { contrastOf, renderLight } from './testing/lightContrast';
import { PIECE_ORDER } from './themeTokens';

let cleanUp = () => {};
afterEach(() => cleanUp());

const show = (node: React.ReactNode, selector: string) => {
  cleanUp = renderLight(node);
  return document.querySelector(selector)!;
};

describe('avatars in light mode', () => {
  it.each(['primary.main', ...PIECE_ORDER.map((piece) => `piece.${piece}`)])(
    'the initial is readable on %s',
    (bgcolor) => {
      const avatar = show(<Avatar sx={{ bgcolor }}>A</Avatar>, '.MuiAvatar-root');
      expect(contrastOf(avatar)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('the initial is readable without a fill of its own', () => {
    expect(contrastOf(show(<Avatar>A</Avatar>, '.MuiAvatar-root'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('the X of a primary chip in light mode', () => {
  it.each(['outlined', 'filled'] as const)('is visible on a chip that is %s', (variant) => {
    const x = show(
      <Chip label="Player 1" color="primary" variant={variant} onDelete={() => {}} />,
      '.MuiChip-deleteIcon',
    );
    expect(contrastOf(x)).toBeGreaterThanOrEqual(3);
  });
});
