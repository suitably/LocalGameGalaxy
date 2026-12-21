import type { PlayerSheet, RowState, QwixxSheetType, SheetRowDefinition } from './types';
import {
  getLockNumbers,
  getRowCrossCount,
  getRowNumbersForSheet,
  minLockCrosses,
} from './qwixxScoring';

export function canCrossNumber(
  rowNumbers: number[],
  crossed: number[],
  numToCross: number,
): boolean {
  const targetIndex = rowNumbers.indexOf(numToCross);
  if (targetIndex === -1) return false;
  if (crossed.includes(numToCross)) return false;

  // Must be to the right of all previously crossed numbers
  const lastCrossed = crossed[crossed.length - 1];
  if (lastCrossed !== undefined) {
    const lastIndex = rowNumbers.indexOf(lastCrossed);
    if (targetIndex <= lastIndex) return false;
  }

  return true;
}

export function canUncrossNumber(crossed: number[], num: number): boolean {
  return crossed.length > 0 && crossed[crossed.length - 1] === num;
}

export function canLockRow(
  rowDef: SheetRowDefinition,
  rowState: RowState,
  numToCross: number,
  sheetType?: QwixxSheetType,
): boolean {
  if (!getLockNumbers(rowDef).includes(numToCross)) return false;
  const lockCell = rowDef.cells.find((c) => c.number === numToCross);
  const lockBonus = lockCell?.isDouble && sheetType === 'double_numbers' ? 2 : 1;
  const currentCount = getRowCrossCount(rowDef, rowState, sheetType);
  return currentCount + lockBonus >= minLockCrosses(sheetType);
}

export function canCrossBigPointsBonus(
  sheet: PlayerSheet,
  bonusRowId: string,
  numToCross: number,
): boolean {
  const bonusRowState = sheet.bonusRows?.[bonusRowId];
  if (!bonusRowState) return false;

  const rowNumbers = getRowNumbersForSheet(sheet, bonusRowId);
  if (!canCrossNumber(rowNumbers, bonusRowState.crossed, numToCross)) return false;

  // Must have at least one cross in the same column in adjacent rows
  if (bonusRowId === 'bonus_red_yellow') {
    return sheet.red.crossed.includes(numToCross) || sheet.yellow.crossed.includes(numToCross);
  } else if (bonusRowId === 'bonus_green_blue') {
    return sheet.green.crossed.includes(numToCross) || sheet.blue.crossed.includes(numToCross);
  }

  return false;
}
