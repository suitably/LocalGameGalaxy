// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../lib/storage';
import { sudokuGenerator } from './logic/sudokuGenerator';
import { SudokuGame } from './SudokuGame';

const header = vi.hoisted(() => ({ setMenuItems: () => {} }));
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  localStorage.clear();
  // A board one mistake away from the end. The test tries 1 first, so 1 must be wrong here:
  // the right digit locks the cell and the game would go on.
  const { grid } = sudokuGenerator.generatePuzzle('easy');
  const empty = grid.flat().find((c) => !c.isInitial && c.solution !== 1)!;
  localStorage.setItem(
    STORAGE_KEYS.SUDOKU_STATE,
    JSON.stringify({
      grid,
      difficulty: 'easy',
      selectedCell: { row: empty.row, col: empty.col },
      isPencilMode: false,
      mistakes: 2,
      maxMistakes: 3,
      timeElapsed: 0,
      isPaused: false,
      isCompleted: false,
      isGameOver: false,
      hintsUsed: 0,
    }),
  );
});

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label);
const key = (k: string) =>
  act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k })));

describe('Sudoku result dialog', () => {
  it('closes to the finished board, which offers a new game', async () => {
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () =>
      root.render(
        <ThemeProvider theme={createTheme()}>
          <SudokuGame />
        </ThemeProvider>,
      ),
    );
    for (let digit = 1; digit <= 9; digit++) await key(String(digit));
    expect(document.body.textContent).toContain('sudoku.game_over.title');
    await act(async () => button('common.close')!.click());
    act(() => void vi.advanceTimersByTime(1000)); // the dialog's exit transition
    await act(async () => button('sudoku.new_game')!.click());
    expect(button('sudoku.new_game')).toBeUndefined();
    act(() => root.unmount());
  });
});
