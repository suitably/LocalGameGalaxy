// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { useSudoku } from './useSudoku';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a Sudoku timer tick', () => {
  it('keeps the handlers and the board, and saves the clock only every ten seconds', () => {
    let game!: ReturnType<typeof useSudoku>;
    const Probe = () => {
      game = useSudoku('easy');
      return null;
    };
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe />));
    const { inputNumber, eraseCell, undo, useHint, togglePencilMode, selectCell } = game;
    const { grid } = game.state;
    const writes = vi.spyOn(storage, 'setJson');
    const stateWrites = () =>
      writes.mock.calls.filter(([key]) => key === STORAGE_KEYS.SUDOKU_STATE).length;
    const seconds = (n: number) => {
      for (let i = 0; i < n; i++) act(() => void vi.advanceTimersByTime(1000));
    };

    seconds(9);
    expect(stateWrites()).toBe(0);
    seconds(1);
    expect(stateWrites()).toBe(1);
    expect(game).toMatchObject({
      inputNumber,
      eraseCell,
      undo,
      useHint,
      togglePencilMode,
      selectCell,
    });
    expect(game.state.grid).toBe(grid);

    seconds(3);
    act(() => root.unmount());
    expect(storage.getJson(STORAGE_KEYS.SUDOKU_STATE, null)).toMatchObject({ timeElapsed: 13 });
  });
});
