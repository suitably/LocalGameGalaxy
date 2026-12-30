// @vitest-environment happy-dom
import { Box } from '@mui/material';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastOf, renderInMode } from '../../../lib/testing/lightContrast';
import type { RowColor } from '../logic/types';
import { QwixxCell } from './QwixxCell';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

let cleanUp = () => {};
afterEach(() => cleanUp());

const COLORS: RowColor[] = ['red', 'yellow', 'green', 'blue'];

describe('extra box of the sheet "Double – Sub-Boxes" (#2370)', () => {
  const extraBox = (color: RowColor, isCrossed: boolean, isSubCrossed = false) => {
    cleanUp = renderInMode(
      'light',
      <Box sx={{ bgcolor: `piece.${color}` }}>
        <QwixxCell
          cell={{ number: 5, color, hasSubBox: true }}
          color={color}
          isCrossed={isCrossed}
          isSubCrossed={isSubCrossed}
          isClickable
          disabled={false}
          isHighlighted={false}
          isLastNumber={false}
          isBonusRow={false}
          onTap={() => {}}
        />
      </Box>,
    );
    return document.querySelector('button[aria-label$="extra_box"]')!;
  };

  it.each(COLORS)('is visible on %s before and after its number is crossed', (color) => {
    expect(contrastOf(extraBox(color, false))).toBeGreaterThanOrEqual(3);
    cleanUp();
    expect(contrastOf(extraBox(color, true))).toBeGreaterThanOrEqual(3);
  });

  it('a tick, not the strength of the colour, says that it is crossed', () => {
    const icon = (box: Element) => box.querySelector('svg')!.getAttribute('data-testid');
    const open = icon(extraBox('red', true));
    cleanUp();
    expect(icon(extraBox('red', true, true))).not.toBe(open);
  });
});
