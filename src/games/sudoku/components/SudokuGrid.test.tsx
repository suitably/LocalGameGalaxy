// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { describe, expect, it, vi } from 'vitest';
import type { SudokuCell } from '../logic/types';
import { SudokuGrid } from './SudokuGrid';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { value: number; notes: string }) => `${key} ${o?.value} ${o?.notes}`,
  }),
}));

describe('Sudoku grid for screen readers', () => {
  it('has rows and says which cells are wrong, given or noted', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const grid = Array.from({ length: 9 }, (_, row) =>
      Array.from({ length: 9 }, (_, col): SudokuCell => ({
        row,
        col,
        value: 0,
        solution: 1,
        isInitial: false,
        notes: [],
      })),
    );
    Object.assign(grid[0][0], { value: 5, isError: true });
    Object.assign(grid[0][1], { value: 1, isInitial: true });
    grid[0][2].notes = [2, 7];

    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <ThemeProvider theme={createTheme()}>
          <SudokuGrid grid={grid} selectedCell={null} onSelectCell={() => {}} />
        </ThemeProvider>,
      ),
    );
    expect(host.querySelectorAll('[role="grid"] > [role="row"] > [role="gridcell"]')).toHaveLength(
      81,
    );
    const cells = [...host.querySelectorAll('[role="gridcell"]')];
    expect(cells.slice(0, 4).map((c) => c.getAttribute('aria-label'))).toEqual([
      'sudoku.cellWrong 5 ',
      'sudoku.cellGiven 1 ',
      'sudoku.cellNotes 0 2, 7',
      'sudoku.cellEmpty 0 ',
    ]);
    expect(cells.map((c) => c.getAttribute('aria-invalid')).filter(Boolean)).toEqual(['true']);
    act(() => root.unmount());
  });
});
