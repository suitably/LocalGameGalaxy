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

/** The row open again, whoever had locked it. */
export function openRow(row: RowState): RowState {
  const open = { ...row, isLocked: false };
  delete open.lockedByRoom;
  return open;
}

export function canUncrossNumber(crossed: number[], num: number): boolean {
  return crossed.length > 0 && crossed[crossed.length - 1] === num;
}

/** Crossing `number` closes the row: a lock number with enough crosses already before it. */
export function canLockRow(
  rowDef: SheetRowDefinition,
  rowState: RowState,
  number: number,
  sheetType?: QwixxSheetType,
): boolean {
  return (
    getLockNumbers(rowDef).includes(number) &&
    getRowCrossCount(rowDef, rowState, sheetType) >= minLockCrosses(sheetType)
  );
}

/**
 * The one rule for a new cross in a row: left to right, and a lock number only with enough
 * crosses before it. Bonus rows have no lock.
 */
export function canCrossInRow(
  rowDef: SheetRowDefinition,
  rowState: RowState,
  number: number,
  sheetType?: QwixxSheetType,
): boolean {
  const rowNumbers = rowDef.cells.map((c) => c.number);
  if (!canCrossNumber(rowNumbers, rowState.crossed, number)) return false;
  if (rowDef.isBonusRow || !getLockNumbers(rowDef).includes(number)) return true;
  return canLockRow(rowDef, rowState, number, sheetType);
}

/**
 * Whether a row has a crossed lock number with too few crosses before it. Removing a sub-box or
 * an earlier cross must not lead there; the lock number has to be uncrossed first.
 */
export function lacksCrossesForLock(
  rowDef: SheetRowDefinition,
  rowState: RowState,
  sheetType?: QwixxSheetType,
): boolean {
  const lockNumbers = getLockNumbers(rowDef);
  const first = rowState.crossed.findIndex((n) => lockNumbers.includes(n));
  if (first === -1) return false;
  const before = rowState.crossed.slice(0, first);
  const state = {
    ...rowState,
    crossed: before,
    subCrossed: rowState.subCrossed?.filter((n) => before.includes(n)),
  };
  return getRowCrossCount(rowDef, state, sheetType) < minLockCrosses(sheetType);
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
