import type { SudokuStats } from './types';

/** Guard for the saved statistics: counters are numbers and `bestTime` is an object. */
export function isSudokuStats(v: unknown): v is SudokuStats {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.played === 'number' &&
    typeof s.completed === 'number' &&
    typeof s.bestTime === 'object' &&
    s.bestTime !== null
  );
}
