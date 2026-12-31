// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastOf, renderInMode } from '../../../lib/testing/lightContrast';
import { createInitialSheet } from '../logic/qwixxReducer';
import type { QwixxSheetType } from '../logic/types';
import { QwixxSheet } from './QwixxSheet';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

let cleanUp = () => {};
afterEach(() => cleanUp());

const nothing = () => {};

describe.each(['light', 'dark'] as const)('sheets with a bonus in %s mode (#2396)', (mode) => {
  const show = (sheetType: QwixxSheetType, shields = 0) => {
    cleanUp = renderInMode(
      mode,
      <QwixxSheet
        sheet={{ ...createInitialSheet('Player 1', sheetType), shields }}
        onCrossNumber={nothing}
        onLockRow={nothing}
        onUnlockRow={nothing}
        onAddMiss={nothing}
        onRemoveMiss={nothing}
      />,
    );
  };

  it.each(['red_yellow', 'green_blue'])('the title of the row %s is readable', (row) => {
    show('big_points');
    const title = [...document.querySelectorAll('.MuiTypography-caption')].find(
      (el) => el.textContent === `games.qwixx.bonus_${row}`,
    )!;
    expect(contrastOf(title)).toBeGreaterThanOrEqual(4.5);
  });

  it('the star at the end of a bonus row is visible', () => {
    show('big_points');
    const stars = document.querySelectorAll('[role="group"] [data-testid="StarRoundedIcon"]');
    expect(stars).toHaveLength(2);
    stars.forEach((star) => expect(contrastOf(star)).toBeGreaterThanOrEqual(3));
  });

  it.each([0, 2])('the counter of %i active shields is readable', (shields) => {
    show('bonus', shields);
    const chip = document.querySelector('.MuiChip-root:has([data-testid="ShieldRoundedIcon"])')!;
    expect(chip.textContent).toBe(`games.qwixx.active_shields: ${shields}`);
    expect(contrastOf(chip.querySelector('.MuiChip-label')!)).toBeGreaterThanOrEqual(4.5);
    const shield = chip.querySelector('svg')!;
    expect(contrastOf(shield)).toBeGreaterThanOrEqual(3);
    expect(getComputedStyle(shield).color).toBe(getComputedStyle(chip).color);
  });
});
