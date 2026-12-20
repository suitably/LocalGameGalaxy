/**
 * sudokuGenerator.ts - 9x9 Sudoku Board Generator & Solver
 */

import type { SudokuDifficulty, SudokuGridData } from './types';
import { shuffle } from '../../../lib/utils/shuffle';

const countHoles = (m: number[][]): number => m.flat().filter((v) => v === 0).length;

export const sudokuGenerator = {
  /**
   * Checks if placing a number at grid[row][col] is valid in a raw 9x9 number matrix.
   */
  isValidPlacement(matrix: number[][], row: number, col: number, num: number): boolean {
    for (let i = 0; i < 9; i++) {
      if (matrix[row][i] === num || matrix[i][col] === num) {
        return false;
      }
    }

    const startRow = Math.floor(row / 3) * 3;
    const startCol = Math.floor(col / 3) * 3;

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (matrix[startRow + r][startCol + c] === num) {
          return false;
        }
      }
    }

    return true;
  },

  /**
   * Solves/generates a full valid 9x9 Sudoku solution matrix using backtracking.
   */
  fillBoard(matrix: number[][]): boolean {
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        if (matrix[row][col] === 0) {
          const numbers = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
          for (const num of numbers) {
            if (this.isValidPlacement(matrix, row, col, num)) {
              matrix[row][col] = num;
              if (this.fillBoard(matrix)) {
                return true;
              }
              matrix[row][col] = 0;
            }
          }
          return false;
        }
      }
    }
    return true;
  },

  /**
   * Counts solutions of a 9x9 matrix (MRV backtracking), stopping at `limit`.
   * The matrix is restored before returning.
   */
  countSolutions(matrix: number[][], limit = 2): number {
    let best: { r: number; c: number; cands: number[] } | null = null;
    for (let r = 0; r < 9 && best?.cands.length !== 0; r++) {
      for (let c = 0; c < 9; c++) {
        if (matrix[r][c] !== 0) continue;
        const cands: number[] = [];
        for (let n = 1; n <= 9; n++) {
          if (this.isValidPlacement(matrix, r, c, n)) cands.push(n);
        }
        if (!best || cands.length < best.cands.length) best = { r, c, cands };
        if (cands.length === 0) break;
      }
    }
    if (!best) return 1;
    let total = 0;
    for (const n of best.cands) {
      matrix[best.r][best.c] = n;
      total += this.countSolutions(matrix, limit - total);
      matrix[best.r][best.c] = 0;
      if (total >= limit) break;
    }
    return total;
  },

  /**
   * Generates a completed 9x9 solution matrix.
   */
  generateSolutionMatrix(): number[][] {
    const matrix: number[][] = Array.from({ length: 9 }, () => Array(9).fill(0));
    this.fillBoard(matrix);
    return matrix;
  },

  /**
   * Removes up to `holes` cells from a copy of `solution`, keeping the solution unique.
   */
  digHoles(solution: number[][], holes: number): number[][] {
    const puzzleMatrix = solution.map((row) => [...row]);
    let holesDug = 0;
    const positions: { row: number; col: number }[] = [];
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        positions.push({ row: r, col: c });
      }
    }
    for (const { row, col } of shuffle(positions)) {
      if (holesDug >= holes) break;
      const original = puzzleMatrix[row][col];
      puzzleMatrix[row][col] = 0;
      // Keep the hole only when the puzzle stays uniquely solvable.
      if (this.countSolutions(puzzleMatrix, 2) === 1) {
        holesDug++;
      } else {
        puzzleMatrix[row][col] = original;
      }
    }
    return puzzleMatrix;
  },

  /**
   * Creates a playable Sudoku grid with holes according to difficulty.
   */
  generatePuzzle(difficulty: SudokuDifficulty): { grid: SudokuGridData; solution: number[][] } {
    const solution = this.generateSolutionMatrix();
    const cluesTarget =
      {
        easy: 38,
        medium: 32,
        hard: 28,
        expert: 24,
      }[difficulty] || 32;

    // Digging keeps uniqueness, so the target can fall short; retry a few times and keep the best.
    let puzzleMatrix = this.digHoles(solution, 81 - cluesTarget);
    for (let attempt = 1; attempt < 4 && countHoles(puzzleMatrix) < 81 - cluesTarget; attempt++) {
      const next = this.digHoles(solution, 81 - cluesTarget);
      if (countHoles(next) > countHoles(puzzleMatrix)) puzzleMatrix = next;
    }

    const grid: SudokuGridData = Array.from({ length: 9 }, (_, r) =>
      Array.from({ length: 9 }, (_, c) => ({
        row: r,
        col: c,
        value: puzzleMatrix[r][c],
        solution: solution[r][c],
        isInitial: puzzleMatrix[r][c] !== 0,
        notes: [],
        isError: false,
      })),
    );

    return { grid, solution };
  },

  /**
   * Calculates the remaining count of each digit 1-9 on the board.
   */
  getRemainingCounts(grid: SudokuGridData): Record<number, number> {
    const counts: Record<number, number> = {
      1: 9,
      2: 9,
      3: 9,
      4: 9,
      5: 9,
      6: 9,
      7: 9,
      8: 9,
      9: 9,
    };

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const val = grid[r][c].value;
        if (val >= 1 && val <= 9 && !grid[r][c].isError) {
          counts[val] = Math.max(0, (counts[val] || 9) - 1);
        }
      }
    }

    return counts;
  },

  /**
   * Checks if the entire board is correctly filled.
   */
  isBoardComplete(grid: SudokuGridData): boolean {
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const cell = grid[r][c];
        if (cell.value === 0 || cell.value !== cell.solution || cell.isError) {
          return false;
        }
      }
    }
    return true;
  },
};
