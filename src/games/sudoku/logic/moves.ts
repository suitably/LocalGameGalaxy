/**
 * moves.ts - Pure rules for Sudoku stats, undo history and resuming a saved game.
 */

import type {
  SudokuDifficulty,
  SudokuGridData,
  SudokuMove,
  SudokuState,
  SudokuStats,
} from './types';

/** A saved state can be resumed only while it is still running. */
export function isResumableState(saved: SudokuState | null): saved is SudokuState {
  return !!saved && !!saved.grid && !saved.isCompleted && !saved.isGameOver;
}

/** A filled cell is wrong when its digit is not the solution, however the digit got there. */
function isWrongDigit(value: number, solution: number): boolean {
  return value !== 0 && value !== solution;
}

/** Marks every wrong digit of a saved board; older versions could save one unmarked (#1387). */
export function markWrongDigits(grid: SudokuGridData): SudokuGridData {
  return grid.map((r) => r.map((c) => ({ ...c, isError: isWrongDigit(c.value, c.solution) })));
}

/** Stats at app start: a freshly generated first puzzle counts as played. */
export function initialStats(stored: SudokuStats, resuming: boolean): SudokuStats {
  return resuming ? stored : { ...stored, played: stored.played + 1 };
}

/** True while the puzzle has no entered digits and no hints, so a new game need not count again. */
export function isUntouched(state: SudokuState): boolean {
  return (
    state.hintsUsed === 0 && state.grid.every((r) => r.every((c) => c.isInitial || c.value === 0))
  );
}

/** A saved puzzle somebody worked on; the page saves a fresh one as soon as it opens. */
export const isStartedPuzzle = (saved: SudokuState): boolean =>
  isResumableState(saved) &&
  (saved.grid.some((r) => r.some((c) => !c.isInitial && c.value !== 0)) || saved.hintsUsed > 0);

/** Records a finished game (by input or by the last hint). */
export function recordCompletion(
  stats: SudokuStats,
  difficulty: SudokuDifficulty,
  timeElapsed: number,
): SudokuStats {
  const best = stats.bestTime[difficulty];
  return {
    ...stats,
    completed: stats.completed + 1,
    bestTime: {
      ...stats.bestTime,
      [difficulty]: best === null ? timeElapsed : Math.min(best, timeElapsed),
    },
  };
}

/** Undo is only allowed while the game is running. */
export function canUndo(
  state: Pick<SudokuState, 'isPaused' | 'isCompleted' | 'isGameOver'>,
  history: SudokuMove[],
): boolean {
  return history.length > 0 && !state.isPaused && !state.isCompleted && !state.isGameOver;
}

/** A hint overwrites the cell, so earlier history entries for it must not be replayed. */
export function dropMovesForCell(history: SudokuMove[], row: number, col: number): SudokuMove[] {
  return history.filter((m) => m.row !== row || m.col !== col);
}

export function applyUndo(grid: SudokuGridData, move: SudokuMove): SudokuGridData {
  return grid.map((r, rIdx) =>
    r.map((c, cIdx) => {
      if (rIdx === move.row && cIdx === move.col) {
        return {
          ...c,
          value: move.prevValue,
          notes: move.prevNotes,
          isError: isWrongDigit(move.prevValue, c.solution),
        };
      }
      const cleared = move.clearedPeers?.some((p) => p.row === rIdx && p.col === cIdx);
      // A cell solved in the meantime (by a hint) gets no notes back.
      if (!cleared || (c.value !== 0 && c.value === c.solution)) return c;
      return { ...c, notes: [...c.notes, move.newValue].sort((a, b) => a - b) };
    }),
  );
}
