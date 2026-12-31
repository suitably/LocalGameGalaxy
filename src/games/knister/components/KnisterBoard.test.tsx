// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastOf, renderInMode } from '../../../lib/testing/lightContrast';
import { PIECE_ORDER } from '../../../lib/themeTokens';
import { KnisterBoard } from './KnisterBoard';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

let cleanUp = () => {};
afterEach(() => cleanUp());

const boards = (['light', 'dark'] as const).flatMap((mode) =>
  [undefined, ...PIECE_ORDER.keys()].map((slot) => ({ mode, slot })),
);

describe('KnisterBoard after a roll (#2370)', () => {
  const cells = (mode: 'light' | 'dark', slot?: number) => {
    const grid = Array.from({ length: 5 }, () => Array<number | null>(5).fill(null));
    grid[0][0] = 9;
    cleanUp = renderInMode(
      mode,
      <KnisterBoard grid={grid} currentSum={7} onCellClick={() => {}} playerSlot={slot} />,
    );
    return [...document.querySelectorAll('button')];
  };

  it.each(boards)('the number a tap would place is readable: $mode, seat $slot', (board) => {
    const preview = cells(board.mode, board.slot)[1].querySelector('.MuiTypography-root')!;
    expect(preview.textContent).toBe('7');
    expect(contrastOf(preview)).toBeGreaterThanOrEqual(4.5);
  });

  it('only a placed number is bold', () => {
    const [placed, free] = cells('light');
    expect(getComputedStyle(placed).fontWeight).toBe('800');
    expect(getComputedStyle(free.querySelector('.MuiTypography-root')!).fontWeight).toBe('400');
  });
});
