import type {
  PlayerSheet,
  RowState,
  RowColor,
  QwixxSheetType,
  QwixxScoreBreakdown,
  SheetRowDefinition,
} from './types';
import { getSheetDefinition, getSheetRows } from './sheetDefinitions';

const ROW_NUMBERS: Record<RowColor, number[]> = {
  red: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  yellow: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  green: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
  blue: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
};

export const calculateRowScore = (crossCount: number): number => {
  if (crossCount <= 0) return 0;
  return (crossCount * (crossCount + 1)) / 2;
};

export const getRowNumbersForSheet = (sheet: PlayerSheet, rowId: string): number[] => {
  const rows = getSheetRows(sheet.sheetType, sheet.presetIndex, sheet.customRows);
  const regularRow = rows.find((r) => r.id === rowId);
  if (regularRow) return regularRow.cells.map((c) => c.number);

  const sheetDef = getSheetDefinition(sheet.sheetType);
  const bonusRow = sheetDef.bonusRows?.find((r) => r.id === rowId);
  if (bonusRow) return bonusRow.cells.map((c) => c.number);

  return (ROW_NUMBERS as Record<string, number[]>)[rowId] || [];
};

export const getRowCrossCount = (
  rowDef: SheetRowDefinition,
  rowState: RowState,
  sheetType?: QwixxSheetType,
): number => {
  let count = rowState.crossed.length;
  if (sheetType === 'double_numbers') {
    rowDef.cells.forEach((cell) => {
      if (cell.isDouble && rowState.crossed.includes(cell.number)) {
        count += 1;
      }
    });
  }
  if (rowState.subCrossed) {
    count += rowState.subCrossed.length;
  }
  return count;
};

/** Numbers that lock the row when crossed: 2/12 (Classic), 15/16 or 3/2 (Longo). */
export const getLockNumbers = (rowDef: SheetRowDefinition): number[] =>
  rowDef.lockNumbers ?? [rowDef.lockNumber];

export const minLockCrosses = (sheetType?: QwixxSheetType) => (sheetType === 'longo' ? 6 : 5);

/**
 * The lock bonus (+1 cross) only counts when the player closed the row themselves by crossing
 * a lock number with enough crosses. A row closed by tapping the lock (another player closed
 * it) is locked without a bonus.
 */
export const hasLockBonus = (
  rowDef: SheetRowDefinition,
  rowState: RowState,
  sheetType?: QwixxSheetType,
): boolean =>
  rowState.isLocked &&
  getLockNumbers(rowDef).some((n) => rowState.crossed.includes(n)) &&
  getRowCrossCount(rowDef, rowState, sheetType) >= minLockCrosses(sheetType);

export const calculateTotalScore = (sheet: PlayerSheet): QwixxScoreBreakdown => {
  const rows = getSheetRows(sheet.sheetType || 'classic', sheet.presetIndex, sheet.customRows);

  const counts: Record<RowColor, number> = {
    red: 0,
    yellow: 0,
    green: 0,
    blue: 0,
  };

  // 1. Count crosses per cell color across all regular rows
  rows.forEach((rowDef) => {
    const rowState = sheet[rowDef.defaultColor];
    if (!rowState) return;

    rowDef.cells.forEach((cell) => {
      if (rowState.crossed.includes(cell.number)) {
        counts[cell.color] += 1;

        // Double number bonus (double_numbers variant)
        if (cell.isDouble && sheet.sheetType === 'double_numbers') {
          counts[cell.color] += 1;
        }
      }

      // Sub-box bonus (double_sub variant)
      if (rowState.subCrossed?.includes(cell.number)) {
        counts[cell.color] += 1;
      }
    });

    // Row lock bonus counts for the row's lockColor (e.g. in Gemixxt A row 1 lock is Blue)
    if (hasLockBonus(rowDef, rowState, sheet.sheetType)) {
      const lockColor = rowDef.lockColor || rowDef.defaultColor;
      counts[lockColor] += 1;
    }
  });

  // 2. Big Points Bonus Rows: Add bonus crosses to BOTH linked color rows
  let bonusRedYellowCount = 0;
  let bonusGreenBlueCount = 0;

  if (sheet.sheetType === 'big_points' && sheet.bonusRows) {
    const ryRow = sheet.bonusRows.bonus_red_yellow;
    const gbRow = sheet.bonusRows.bonus_green_blue;

    if (ryRow) {
      bonusRedYellowCount = ryRow.crossed.length;
      counts.red += bonusRedYellowCount;
      counts.yellow += bonusRedYellowCount;
    }

    if (gbRow) {
      bonusGreenBlueCount = gbRow.crossed.length;
      counts.green += bonusGreenBlueCount;
      counts.blue += bonusGreenBlueCount;
    }
  }

  const red = calculateRowScore(counts.red);
  const yellow = calculateRowScore(counts.yellow);
  const green = calculateRowScore(counts.green);
  const blue = calculateRowScore(counts.blue);

  // 3. Stairs Scoring (5th Category)
  let stairsBonus: number | undefined;
  if (sheet.sheetType === 'connected_stairs') {
    let stairCrossCount = 0;
    rows.forEach((rowDef) => {
      const rowState = sheet[rowDef.defaultColor];
      if (!rowState) return;
      rowDef.cells.forEach((cell) => {
        if (cell.isStair && rowState.crossed.includes(cell.number)) {
          stairCrossCount += 1;
        }
      });
    });
    stairsBonus = calculateRowScore(stairCrossCount);
  }

  const missesPenalty = sheet.misses * 5;
  const total = red + yellow + green + blue + (stairsBonus || 0) - missesPenalty;

  return {
    red,
    yellow,
    green,
    blue,
    bonusRedYellow: bonusRedYellowCount > 0 ? bonusRedYellowCount : undefined,
    bonusGreenBlue: bonusGreenBlueCount > 0 ? bonusGreenBlueCount : undefined,
    stairsBonus,
    missesPenalty,
    total,
  };
};
