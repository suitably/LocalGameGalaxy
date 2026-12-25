/**
 * sudokuGenerator.ts - 9x9 Sudoku Board Generator & Solver
 */

import type { SudokuDifficulty, SudokuGridData } from './types';
import { shuffle } from '../../../lib/utils/shuffle';

const countHoles = (m: number[][]): number => m.flat().filter((v) => v === 0).length;

const boxOf = (cell: number) => Math.floor(cell / 27) * 3 + Math.floor((cell % 9) / 3);

const bitCount = (mask: number): number => {
  let count = 0;
  for (; mask !== 0; mask &= mask - 1) count++;
  return count;
};

/**
 * Backtracking over the empty cell with the fewest candidates. The digits used per row, column and
 * box are bit masks, updated while searching, because generating a puzzle runs this about 80 times
 * on the main thread.
 */
function countBitmaskSolutions(matrix: number[][], limit: number): number {
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  const empty: number[] = [];
  const toggle = (cell: number, bit: number) => {
    rows[Math.floor(cell / 9)] ^= bit;
    cols[cell % 9] ^= bit;
    boxes[boxOf(cell)] ^= bit;
  };
  for (let cell = 0; cell < 81; cell++) {
    const value = matrix[Math.floor(cell / 9)][cell % 9];
    if (value === 0) empty.push(cell);
    else toggle(cell, 1 << (value - 1));
  }

  const search = (depth: number, wanted: number): number => {
    if (depth === empty.length) return 1;
    let best = depth;
    let candidates = 0;
    let fewest = 10;
    for (let i = depth; i < empty.length && fewest > 1; i++) {
      const cell = empty[i];
      const free = 0x1ff & ~(rows[Math.floor(cell / 9)] | cols[cell % 9] | boxes[boxOf(cell)]);
      const count = bitCount(free);
      if (count < fewest) {
        best = i;
        candidates = free;
        fewest = count;
      }
    }
    const cell = empty[best];
    empty[best] = empty[depth];
    empty[depth] = cell;
    let total = 0;
    for (let free = candidates; free !== 0 && total < wanted; free &= free - 1) {
      const bit = free & -free;
      toggle(cell, bit);
      total += search(depth + 1, wanted - total);
      toggle(cell, bit);
    }
    return total;
  };

  return search(0, limit);
}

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

  /** Counts solutions of a 9x9 matrix without conflicting digits, up to `limit`; leaves it unchanged. */
  countSolutions(matrix: number[][], limit = 2): number {
    return countBitmaskSolutions(matrix, limit);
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
