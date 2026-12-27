/**
 * session.ts - Pure transitions of a running Sudoku: board, undo history and statistics together.
 * React may call an updater twice, so nothing here has a side effect.
 */

import { applyUndo, canUndo, dropMovesForCell, recordCompletion } from './moves';
import { sudokuGenerator } from './sudokuGenerator';
import type { SudokuCell, SudokuMove, SudokuState, SudokuStats } from './types';

export interface SudokuSession {
  state: SudokuState;
  history: SudokuMove[];
  stats: SudokuStats;
}

type CellChange = Pick<SudokuCell, 'value' | 'notes'> & { isError?: boolean };

/** The selected cell while the game runs and the player may change it. */
function editableCell(state: SudokuState): SudokuCell | null {
  if (state.isPaused || state.isCompleted || state.isGameOver || !state.selectedCell) return null;
  const cell = state.grid[state.selectedCell.row][state.selectedCell.col];
  return cell.isInitial ? null : cell;
}

/** Changes one cell and records it for undo. */
function changeCell(
  session: SudokuSession,
  cell: SudokuCell,
  change: CellChange,
  clearedPeers?: SudokuMove['clearedPeers'],
): SudokuSession {
  const move: SudokuMove = {
    row: cell.row,
    col: cell.col,
    prevValue: cell.value,
    newValue: change.value,
    prevNotes: cell.notes,
    newNotes: change.notes,
    clearedPeers,
  };
  const grid = session.state.grid.map((r) =>
    r.map((c) => {
      if (c.row === cell.row && c.col === cell.col) return { ...c, ...change };
      if (clearedPeers?.some((p) => p.row === c.row && p.col === c.col)) {
        return { ...c, notes: c.notes.filter((n) => n !== change.value) };
      }
      return c;
    }),
  );
  return { ...session, state: { ...session.state, grid }, history: [...session.history, move] };
}

/** Ends the game when the board is complete and counts it. */
function settle(session: SudokuSession): SudokuSession {
  const { state, stats } = session;
  if (!sudokuGenerator.isBoardComplete(state.grid)) return session;
  return {
    ...session,
    state: { ...state, isCompleted: true },
    stats: recordCompletion(stats, state.difficulty, state.timeElapsed),
  };
}

const seesCell = (a: SudokuCell, b: SudokuCell) =>
  a.row === b.row ||
  a.col === b.col ||
  (Math.floor(a.row / 3) === Math.floor(b.row / 3) &&
    Math.floor(a.col / 3) === Math.floor(b.col / 3));

export function enterNumber(session: SudokuSession, num: number): SudokuSession {
  const { state } = session;
  const cell = editableCell(state);
  if (!cell || cell.value === cell.solution) return session;

  if (state.isPencilMode) {
    const notes = cell.notes.includes(num)
      ? cell.notes.filter((n) => n !== num)
      : [...cell.notes, num].sort((a, b) => a - b);
    return changeCell(session, cell, { value: cell.value, notes, isError: cell.isError });
  }

  // The same wrong digit again changes nothing, so it costs no second mistake (#1573).
  if (cell.value === num) return session;

  if (num !== cell.solution) {
    const next = changeCell(session, cell, { value: num, notes: cell.notes, isError: true });
    const mistakes = state.mistakes + 1;
    return {
      ...next,
      state: { ...next.state, mistakes, isGameOver: mistakes >= state.maxMistakes },
    };
  }

  const clearedPeers = state.grid
    .flat()
    .filter((c) => c !== cell && seesCell(c, cell) && c.notes.includes(num))
    .map(({ row, col }) => ({ row, col }));
  return settle(changeCell(session, cell, { value: num, notes: [], isError: false }, clearedPeers));
}

export function eraseSelected(session: SudokuSession): SudokuSession {
  const cell = editableCell(session.state);
  if (!cell || (cell.value === 0 && cell.notes.length === 0)) return session;
  return changeCell(session, cell, { value: 0, notes: [], isError: false });
}

export function undoLast(session: SudokuSession): SudokuSession {
  const { state, history } = session;
  if (!canUndo(state, history)) return session;
  const grid = applyUndo(state.grid, history[history.length - 1]);
  return { ...session, state: { ...state, grid }, history: history.slice(0, -1) };
}

/** Fills the selected cell with its solution; a hint cannot be undone. */
export function applyHint(session: SudokuSession): SudokuSession {
  const { state, history } = session;
  const cell = editableCell(state);
  if (!cell || cell.value === cell.solution) return session;
  const grid = state.grid.map((r) =>
    r.map((c) =>
      c.row === cell.row && c.col === cell.col
        ? { ...c, value: c.solution, isError: false, notes: [] }
        : c,
    ),
  );
  return settle({
    ...session,
    state: { ...state, grid, hintsUsed: state.hintsUsed + 1 },
    history: dropMovesForCell(history, cell.row, cell.col),
  });
}
