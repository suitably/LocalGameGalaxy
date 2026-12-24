import { describe, expect, it } from 'vitest';
import {
  applyUndo,
  canUndo,
  isUntouched,
  dropMovesForCell,
  initialStats,
  markWrongDigits,
  recordCompletion,
} from './moves';
import type { SudokuState, SudokuMove, SudokuStats } from './types';

const stats: SudokuStats = {
  played: 2,
  completed: 1,
  bestTime: { easy: 50, medium: null, hard: null, expert: null },
};
const move = (row: number, col: number): SudokuMove => ({
  row,
  col,
  prevValue: 0,
  newValue: 1,
  prevNotes: [],
  newNotes: [],
});

describe('sudoku moves', () => {
  it('counts a fresh first puzzle as played, not a resumed one', () => {
    expect(initialStats(stats, false).played).toBe(3);
    expect(initialStats(stats, true).played).toBe(2);
  });

  it('records completion and keeps the best time', () => {
    expect(recordCompletion(stats, 'easy', 80).bestTime.easy).toBe(50);
    expect(recordCompletion(stats, 'easy', 30).bestTime.easy).toBe(30);
    expect(recordCompletion(stats, 'hard', 99)).toMatchObject({
      completed: 2,
      bestTime: { hard: 99 },
    });
  });

  it('blocks undo while paused, completed, game over or without history', () => {
    const run = { isPaused: false, isCompleted: false, isGameOver: false };
    expect(canUndo(run, [move(0, 0)])).toBe(true);
    expect(canUndo(run, [])).toBe(false);
    expect(canUndo({ ...run, isPaused: true }, [move(0, 0)])).toBe(false);
    expect(canUndo({ ...run, isCompleted: true }, [move(0, 0)])).toBe(false);
    expect(canUndo({ ...run, isGameOver: true }, [move(0, 0)])).toBe(false);
  });

  it('drops history entries of a hinted cell only', () => {
    expect(dropMovesForCell([move(0, 0), move(1, 1), move(0, 0)], 0, 0)).toEqual([move(1, 1)]);
  });

  it('applyUndo restores the previous value', () => {
    const grid = [
      [{ row: 0, col: 0, value: 5, solution: 5, isInitial: false, notes: [], isError: true }],
    ];
    expect(applyUndo(grid, move(0, 0))[0][0]).toMatchObject({ value: 0, isError: false });
    // A wrong digit that comes back is marked again (#1387).
    const back = { ...move(0, 0), prevValue: 3 };
    expect(applyUndo(grid, back)[0][0]).toMatchObject({ value: 3, isError: true });
  });

  it('markWrongDigits marks wrong digits only, not empty or correct cells', () => {
    const cell = (value: number, isError?: boolean) => ({
      row: 0,
      col: 0,
      value,
      solution: 5,
      isInitial: false,
      notes: [],
      isError,
    });
    const marked = markWrongDigits([[cell(3, false), cell(0), cell(5), cell(3, true)]]);
    expect(marked[0].map((c) => c.isError)).toEqual([true, false, false, true]);
  });
});

describe('isUntouched', () => {
  const cell = (value: number, isInitial: boolean) => ({
    row: 0,
    col: 0,
    value,
    solution: 1,
    isInitial,
    notes: [],
  });
  const st = (c: ReturnType<typeof cell>, hintsUsed = 0) =>
    ({ grid: [[cell(3, true), c]], hintsUsed }) as unknown as SudokuState;

  it('is true with only given digits', () => {
    expect(isUntouched(st(cell(0, false)))).toBe(true);
  });
  it('is false after an entered digit or a hint', () => {
    expect(isUntouched(st(cell(4, false)))).toBe(false);
    expect(isUntouched(st(cell(0, false), 1))).toBe(false);
  });
});
