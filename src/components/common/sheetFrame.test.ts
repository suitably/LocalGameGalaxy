import { describe, expect, it } from 'vitest';
import { SAFE_BOTTOM } from '../../lib/safeArea';
import { isDismissDrag, SHEET_DISMISS_DISTANCE } from './sheetDrag';
import { sheetPaperSx, SIDE_SHEET_WIDTH } from './sheetPaper';

describe('isDismissDrag', () => {
  it('closes only after a long enough downward pull', () => {
    expect(isDismissDrag(100, 100 + SHEET_DISMISS_DISTANCE)).toBe(true);
    expect(isDismissDrag(100, 99 + SHEET_DISMISS_DISTANCE)).toBe(false);
    expect(isDismissDrag(100, 0)).toBe(false);
  });

  it('ignores a release without a press on the handle', () => {
    expect(isDismissDrag(null, 500)).toBe(false);
  });
});

describe('sheetPaperSx', () => {
  it('caps a bottom sheet and pads the bottom inset', () => {
    expect(sheetPaperSx('bottom', { maxHeight: '90dvh' })).toMatchObject({
      maxHeight: '90dvh',
      pb: SAFE_BOTTOM,
    });
  });

  it('lifts a bottom sheet above an offset instead of padding the inset twice', () => {
    const sx = sheetPaperSx('bottom', { maxHeight: '70dvh', bottomOffset: '64px' });
    expect(sx).toMatchObject({ mb: '64px' });
    expect(sx).not.toHaveProperty('pb');
  });

  it('gives side panels one width and keeps their content above an offset', () => {
    expect(sheetPaperSx('right', { maxHeight: '90dvh', bottomOffset: '64px' })).toMatchObject({
      width: SIDE_SHEET_WIDTH,
      maxWidth: '100vw',
      pb: '64px',
    });
  });
});
