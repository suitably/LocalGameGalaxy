/** Paper styles of `SheetFrame`, kept apart so they can be tested without a DOM. */
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from '../../lib/safeArea';

export type SheetAnchor = 'bottom' | 'right' | 'fullScreen';

/** Width of the right-hand panel; narrower screens use their full width. */
export const SIDE_SHEET_WIDTH = 420;

/** `radius.lg` of DESIGN.md §5. A string, because `sx` multiplies numbers by the theme radius. */
const RADIUS = '20px';

export interface SheetPaperOptions {
  maxHeight: string;
  maxWidth?: number;
  bottomOffset?: string;
}

export const sheetPaperSx = (
  anchor: SheetAnchor,
  { maxHeight, maxWidth, bottomOffset }: SheetPaperOptions,
) => {
  if (anchor === 'bottom') {
    return {
      maxHeight,
      ...(maxWidth === undefined ? {} : { maxWidth, mx: 'auto' }),
      borderTopLeftRadius: RADIUS,
      borderTopRightRadius: RADIUS,
      // An offset already contains the bottom inset and lifts the whole sheet.
      ...(bottomOffset ? { mb: bottomOffset } : { pb: SAFE_BOTTOM }),
      pl: SAFE_LEFT,
      pr: SAFE_RIGHT,
      boxSizing: 'border-box' as const,
    };
  }
  return {
    width: SIDE_SHEET_WIDTH,
    maxWidth: '100vw',
    pt: SAFE_TOP,
    pr: SAFE_RIGHT,
    pb: bottomOffset ?? SAFE_BOTTOM,
    boxSizing: 'border-box' as const,
  };
};
