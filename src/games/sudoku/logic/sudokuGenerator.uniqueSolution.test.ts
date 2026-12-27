import { describe, it, expect } from 'vitest';
import { sudokuGenerator } from './sudokuGenerator';

/** Counts solutions of a 9x9 matrix, stops at `limit`. */
function countSolutions(m: number[][], limit = 2): number {
  let best: { r: number; c: number; cands: number[] } | null = null;
  for (let r = 0; r < 9 && best?.cands.length !== 0; r++) {
    for (let c = 0; c < 9; c++) {
      if (m[r][c] !== 0) continue;
      const cands = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) =>
        sudokuGenerator.isValidPlacement(m, r, c, n),
      );
      if (!best || cands.length < best.cands.length) best = { r, c, cands };
    }
  }
  if (!best) return 1;
  let total = 0;
  for (const n of best.cands) {
    m[best.r][best.c] = n;
    total += countSolutions(m, limit - total);
    m[best.r][best.c] = 0;
    if (total >= limit) break;
  }
  return total;
}

describe('sudoku generator audit', () => {
  it('puzzles have exactly one solution (all difficulties)', { timeout: 60_000 }, () => {
    for (const d of ['easy', 'medium', 'hard', 'expert'] as const) {
      for (let i = 0; i < 4; i++) {
        const { grid } = sudokuGenerator.generatePuzzle(d);
        const m = grid.map((row) => row.map((c) => c.value));
        expect(countSolutions(m), `difficulty ${d} #${i}`).toBe(1);
      }
    }
  });

  it('keeps roughly the target number of givens', { timeout: 60_000 }, () => {
    const targets = { easy: 38, medium: 32, hard: 28, expert: 24 } as const;
    for (const d of ['easy', 'medium', 'hard', 'expert'] as const) {
      const runs = 4;
      let givens = 0;
      for (let i = 0; i < runs; i++) {
        const { grid } = sudokuGenerator.generatePuzzle(d);
        givens += grid.flat().filter((c) => c.isInitial).length;
      }
      expect(givens / runs, `givens ${d}`).toBeLessThanOrEqual(targets[d] + 5);
      expect(givens / runs, `givens ${d}`).toBeGreaterThanOrEqual(targets[d]);
    }
  });
});
