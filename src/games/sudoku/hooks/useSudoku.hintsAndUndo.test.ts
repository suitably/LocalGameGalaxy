import { describe, expect, it, vi } from 'vitest';

// Minimal hook runner: the tests run without a DOM, so React's hooks are replaced by a
// synchronous slot store (effects are not run).
const rt = vi.hoisted(() => ({ slots: [] as unknown[], i: 0, render: () => {} }));
vi.mock('react', () => ({
  useState: <T>(init: T | (() => T)) => {
    const idx = rt.i++;
    if (!(idx in rt.slots)) rt.slots[idx] = typeof init === 'function' ? (init as () => T)() : init;
    const set = (v: T | ((p: T) => T)) => {
      rt.slots[idx] = typeof v === 'function' ? (v as (p: T) => T)(rt.slots[idx] as T) : v;
      rt.render();
    };
    return [rt.slots[idx], set];
  },
  useEffect: () => undefined,
  useCallback: <T>(fn: T) => fn,
  useMemo: <T>(fn: () => T) => fn(),
}));
vi.mock('./useSudokuPersistence', () => ({ useSudokuPersistence: () => undefined }));

import { useSudoku } from './useSudoku';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { SudokuState } from '../logic/types';

function mount(difficulty: 'easy' = 'easy') {
  rt.slots = [];
  const ref: { current: ReturnType<typeof useSudoku> } = { current: undefined as never };
  rt.render = () => {
    rt.i = 0;
    // eslint-disable-next-line react-hooks/rules-of-hooks -- hook stand-in: the test runs the hook outside React
    ref.current = useSudoku(difficulty);
  };
  rt.render();
  return ref;
}

const empties = (s: SudokuState) =>
  s.grid.flat().filter((c) => !c.isInitial && c.value !== c.solution);

describe('useSudoku (audit3)', () => {
  it('LX-5: finishing the board with the last hint counts as a completed game', () => {
    const h = mount();
    for (const cell of empties(h.current.state)) {
      h.current.selectCell(cell.row, cell.col);
      h.current.useHint();
    }
    expect(h.current.state.isCompleted).toBe(true);
    expect(h.current.stats.completed).toBe(1);
  });

  it('LX-6: undo does not take back a hint', () => {
    const h = mount();
    const cell = empties(h.current.state)[0];
    const wrong = cell.solution === 1 ? 2 : 1;
    h.current.selectCell(cell.row, cell.col);
    h.current.inputNumber(wrong);
    h.current.useHint();
    h.current.undo();
    expect(h.current.state.grid[cell.row][cell.col].value).toBe(cell.solution);
  });

  it('LX-7: undo after the board is completed keeps the state consistent', () => {
    const h = mount();
    for (const cell of empties(h.current.state)) {
      h.current.selectCell(cell.row, cell.col);
      h.current.inputNumber(cell.solution);
    }
    expect(h.current.state.isCompleted).toBe(true);
    h.current.undo();
    const s = h.current.state;
    expect(!s.isCompleted || s.grid.flat().every((c) => c.value === c.solution)).toBe(true);
  });

  it('LX-8: the first puzzle counts as played', () => {
    const h = mount();
    for (const cell of empties(h.current.state)) {
      h.current.selectCell(cell.row, cell.col);
      h.current.inputNumber(cell.solution);
    }
    expect(h.current.stats.completed).toBe(1);
    expect(h.current.stats.played).toBeGreaterThanOrEqual(h.current.stats.completed);
  });
});

describe('useSudoku: a wrong digit is always marked (#1387)', () => {
  const cellAt = (s: SudokuState, at: { row: number; col: number }) => s.grid[at.row][at.col];

  /** Two wrong digits in the first empty cell, then undo. */
  function undoSecondWrongDigit() {
    const h = mount();
    const cell = empties(h.current.state)[0];
    const [first, second] = [1, 2, 3].filter((n) => n !== cell.solution);
    h.current.selectCell(cell.row, cell.col);
    h.current.inputNumber(first);
    h.current.inputNumber(second);
    h.current.undo();
    return { h, cell, first };
  }

  it('undo from a second wrong digit marks the first one, and correcting it wins', () => {
    const { h, cell, first } = undoSecondWrongDigit();
    expect(cellAt(h.current.state, cell)).toMatchObject({ value: first, isError: true });

    for (const c of empties(h.current.state).filter((e) => e !== cellAt(h.current.state, cell))) {
      h.current.selectCell(c.row, c.col);
      h.current.inputNumber(c.solution);
    }
    expect(h.current.state.isCompleted).toBe(false);
    expect(h.current.state.grid.flat().filter((c) => c.isError)).toHaveLength(1);

    h.current.selectCell(cell.row, cell.col);
    h.current.inputNumber(cell.solution);
    expect(h.current.state.isCompleted).toBe(true);
  });

  it('a second undo empties the cell without a mark', () => {
    const { h, cell } = undoSecondWrongDigit();
    h.current.undo();
    expect(cellAt(h.current.state, cell)).toMatchObject({ value: 0, isError: false });
  });

  it('loading a saved board marks a wrong digit saved without a mark', () => {
    const { h, cell, first } = undoSecondWrongDigit();
    const saved = structuredClone(h.current.state);
    cellAt(saved, cell).isError = false; // as saved before the fix
    const read = vi
      .spyOn(storage, 'getJson')
      .mockImplementation((key, fallback) =>
        key === STORAGE_KEYS.SUDOKU_STATE ? (saved as never) : fallback,
      );
    const loaded = mount().current.state;
    read.mockRestore();
    expect(cellAt(loaded, cell)).toMatchObject({ value: first, isError: true });
    expect(loaded.grid.flat().filter((c) => c.isError)).toHaveLength(1);
    expect(loaded.mistakes).toBe(2);
  });
});
