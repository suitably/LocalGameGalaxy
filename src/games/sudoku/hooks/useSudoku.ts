/**
 * useSudoku.ts - React Hook Managing Sudoku State, Timer, History & Persistence
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { sudokuGenerator } from '../logic/sudokuGenerator';
import { isSudokuStats } from '../logic/persistedStats';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { initialStats, isResumableState, isUntouched, markWrongDigits } from '../logic/moves';
import {
  applyHint,
  enterNumber,
  eraseSelected,
  undoLast,
  type SudokuSession,
} from '../logic/session';
import type { SudokuDifficulty, SudokuState, SudokuStats } from '../logic/types';

const defaultStats: SudokuStats = {
  played: 0,
  completed: 0,
  bestTime: {
    easy: null,
    medium: null,
    hard: null,
    expert: null,
  },
};

const newState = (difficulty: SudokuDifficulty): SudokuState => ({
  grid: sudokuGenerator.generatePuzzle(difficulty).grid,
  difficulty,
  selectedCell: null,
  isPencilMode: false,
  mistakes: 0,
  maxMistakes: 3,
  timeElapsed: 0,
  isPaused: false,
  isCompleted: false,
  isGameOver: false,
  hintsUsed: 0,
});

function loadSession(difficulty: SudokuDifficulty): SudokuSession {
  const saved = storage.getJson<SudokuState | null>(STORAGE_KEYS.SUDOKU_STATE, null);
  const resuming = isResumableState(saved);
  return {
    state: resuming ? { ...saved, grid: markWrongDigits(saved.grid) } : newState(difficulty),
    history: [],
    stats: initialStats(
      storage.getValidated(STORAGE_KEYS.SUDOKU_STATS, isSudokuStats, defaultStats),
      resuming,
    ),
  };
}

export function useSudoku(initialDifficulty: SudokuDifficulty = 'medium') {
  // Board, undo history and statistics change together, so every transition is one pure update.
  const [session, setSession] = useState<SudokuSession>(() => loadSession(initialDifficulty));
  const { state, stats } = session;

  const setState = useCallback((update: (prev: SudokuState) => SudokuState) => {
    setSession((prev) => ({ ...prev, state: update(prev.state) }));
  }, []);

  // Timer effect
  useEffect(() => {
    if (state.isPaused || state.isCompleted || state.isGameOver) return;

    const timer = setInterval(() => {
      setState((prev) => ({ ...prev, timeElapsed: prev.timeElapsed + 1 }));
    }, 1000);

    return () => clearInterval(timer);
  }, [state.isPaused, state.isCompleted, state.isGameOver, setState]);

  // Persist state
  useEffect(() => {
    if (!state.isCompleted && !state.isGameOver) {
      storage.setJson(STORAGE_KEYS.SUDOKU_STATE, state);
    } else {
      storage.remove(STORAGE_KEYS.SUDOKU_STATE);
    }
  }, [state]);

  // Persist stats
  useEffect(() => {
    storage.setJson(STORAGE_KEYS.SUDOKU_STATS, stats);
  }, [stats]);

  const startNewGame = useCallback(
    (difficulty: SudokuDifficulty = state.difficulty) => {
      const next = newState(difficulty);
      const counts = !isUntouched(state);
      setSession((prev) => ({
        state: next,
        history: [],
        stats: counts ? { ...prev.stats, played: prev.stats.played + 1 } : prev.stats,
      }));
    },
    [state],
  );

  const selectCell = useCallback(
    (row: number, col: number) => {
      setState((prev) => {
        if (prev.isPaused || prev.isCompleted || prev.isGameOver) return prev;
        return {
          ...prev,
          selectedCell: { row, col },
        };
      });
    },
    [setState],
  );

  const inputNumber = useCallback((num: number) => setSession((s) => enterNumber(s, num)), []);
  const eraseCell = useCallback(() => setSession(eraseSelected), []);
  const undo = useCallback(() => setSession(undoLast), []);
  const useHint = useCallback(() => setSession(applyHint), []);

  const togglePencilMode = useCallback(() => {
    setState((prev) => ({ ...prev, isPencilMode: !prev.isPencilMode }));
  }, [setState]);

  const togglePause = useCallback(() => {
    setState((prev) => ({ ...prev, isPaused: !prev.isPaused }));
  }, [setState]);

  const remainingCounts = useMemo(() => {
    return sudokuGenerator.getRemainingCounts(state.grid);
  }, [state.grid]);

  return {
    state,
    stats,
    remainingCounts,
    startNewGame,
    selectCell,
    inputNumber,
    eraseCell,
    undo,
    useHint,
    togglePencilMode,
    togglePause,
  };
}
