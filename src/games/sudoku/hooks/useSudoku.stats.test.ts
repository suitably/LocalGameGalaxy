import { describe, expect, it, vi } from 'vitest';

// Same hook stand-in as useSudoku.hintsAndUndo.test.ts (no DOM, effects not run).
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

function mount() {
  rt.slots = [];
  const ref: { current: ReturnType<typeof useSudoku> } = { current: undefined as never };
  rt.render = () => {
    rt.i = 0;
    // eslint-disable-next-line react-hooks/rules-of-hooks -- hook stand-in: the test runs the hook outside React
    ref.current = useSudoku('medium');
  };
  rt.render();
  return ref;
}

describe('useSudoku stats (audit 4)', () => {
  it('LW-7: choosing a difficulty right after opening (untouched first puzzle) counts one game, not two', () => {
    const h = mount();
    expect(h.current.stats.played).toBe(1); // LX-8: the auto-generated first puzzle
    h.current.startNewGame('hard'); // no progress -> SudokuGame starts directly, no confirm
    expect(h.current.stats.played).toBe(1);
  });
});
