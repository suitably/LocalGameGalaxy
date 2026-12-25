import { describe, expect, it } from 'vitest';
import { applyHint, enterNumber, eraseSelected, undoLast, type SudokuSession } from './session';
import type { SudokuCell } from './types';

/** An empty board whose solution is valid; cells are chosen by hand in each test. */
function session(): SudokuSession {
  const grid = Array.from({ length: 9 }, (_, row) =>
    Array.from({ length: 9 }, (_, col): SudokuCell => ({
      row,
      col,
      value: 0,
      solution: ((row * 3 + Math.floor(row / 3) + col) % 9) + 1,
      isInitial: false,
      notes: [],
    })),
  );
  return {
    state: {
      grid,
      difficulty: 'easy',
      selectedCell: { row: 0, col: 0 },
      isPencilMode: false,
      mistakes: 0,
      maxMistakes: 3,
      timeElapsed: 10,
      isPaused: false,
      isCompleted: false,
      isGameOver: false,
      hintsUsed: 0,
    },
    history: [],
    stats: {
      played: 1,
      completed: 0,
      bestTime: { easy: null, medium: null, hard: null, expert: null },
    },
  };
}

const select = (s: SudokuSession, col: number): SudokuSession => ({
  ...s,
  state: { ...s.state, selectedCell: { row: 0, col } },
});
const pencil = (s: SudokuSession, on = true): SudokuSession => ({
  ...s,
  state: { ...s.state, isPencilMode: on },
});
const cell = (s: SudokuSession, col: number) => s.state.grid[0][col];

describe('sudoku session', () => {
  it('counts the same wrong digit once (#1573)', () => {
    const once = enterNumber(session(), 5);
    const twice = enterNumber(once, 5);
    expect(twice.state.mistakes).toBe(1);
    expect(twice.history).toHaveLength(1);
  });

  it('undo gives the notes a correct digit removed back to the other cells (#1574)', () => {
    let s = pencil(select(session(), 1));
    s = enterNumber(enterNumber(s, 1), 7);
    s = enterNumber(pencil(select(s, 0), false), 1); // the solution of (0,0)
    expect(cell(s, 1).notes).toEqual([7]);
    s = undoLast(s);
    expect(cell(s, 1).notes).toEqual([1, 7]);
    expect(cell(s, 0).value).toBe(0);
  });

  it('undo takes back an erase and a note edit (#1574)', () => {
    let s = enterNumber(pencil(session()), 3);
    s = eraseSelected(s);
    expect(cell(s, 0).notes).toEqual([]);
    s = undoLast(s);
    expect(cell(s, 0).notes).toEqual([3]);
    s = undoLast(s);
    expect(cell(s, 0).notes).toEqual([]);
    expect(s.history).toEqual([]);
  });

  it('erasing an empty cell records nothing', () => {
    expect(eraseSelected(session()).history).toEqual([]);
  });

  it('is pure: the same input gives the same result, once per finished game (#1575)', () => {
    const s = session();
    for (const c of s.state.grid.flat().slice(1)) c.value = c.solution;
    const before = structuredClone(s);
    for (const finish of [(x: SudokuSession) => enterNumber(x, 1), applyHint]) {
      const first = finish(s);
      expect(finish(s)).toEqual(first);
      expect(first.stats.completed).toBe(1);
      expect(first.state.isCompleted).toBe(true);
    }
    expect(s).toEqual(before);
  });
});
