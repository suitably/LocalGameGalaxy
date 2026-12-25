/**
 * useSudokuPersistence.ts - Saves the running puzzle without rewriting it on every timer tick.
 */

import { useCallback, useEffect, useRef } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { SudokuState } from '../logic/types';

/** A change of the clock alone is saved this often; leaving the page saves it at once. */
const CLOCK_SAVE_SECONDS = 10;

export function useSudokuPersistence(state: SudokuState): void {
  const latest = useRef(state);

  const save = useCallback(() => {
    const current = latest.current;
    if (current.isCompleted || current.isGameOver) storage.remove(STORAGE_KEYS.SUDOKU_STATE);
    else storage.setJson(STORAGE_KEYS.SUDOKU_STATE, current);
  }, []);

  useEffect(() => {
    latest.current = state;
  });

  const { grid, difficulty, selectedCell, isPencilMode, mistakes, hintsUsed } = state;
  const { isPaused, isCompleted, isGameOver } = state;
  const clockStep = Math.floor(state.timeElapsed / CLOCK_SAVE_SECONDS);

  useEffect(save, [
    save,
    grid,
    difficulty,
    selectedCell,
    isPencilMode,
    mistakes,
    hintsUsed,
    isPaused,
    isCompleted,
    isGameOver,
    clockStep,
  ]);

  useEffect(() => {
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', saveWhenHidden);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [save]);
}
