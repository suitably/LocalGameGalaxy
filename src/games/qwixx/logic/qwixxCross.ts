import type {
  PlayerSheet,
  QwixxGameState,
  QwixxAction,
  QwixxSheetType,
  RowColor,
  SheetRowDefinition,
} from './types';
import {
  canCrossBigPointsBonus,
  canCrossInRow,
  canLockRow,
  canUncrossNumber,
  lacksCrossesForLock,
  openRow,
} from './qwixxRules';

type CrossNumberAction = Extract<QwixxAction, { type: 'CROSS_NUMBER' }>;
export function crossNumber(
  state: QwixxGameState,
  action: CrossNumberAction,
  rows: SheetRowDefinition[],
  currentSheetType: QwixxSheetType,
): QwixxGameState {
  const { color, number, isBonusRow, rowId } = action;

  // Handle Big Points Bonus Row crossing
  if (isBonusRow && rowId && state.mySheet.bonusRows) {
    const bonusRowState = state.mySheet.bonusRows[rowId];
    if (!bonusRowState) return state;

    const isAlreadyCrossed = bonusRowState.crossed.includes(number);

    let newCrossed: number[];
    if (isAlreadyCrossed) {
      if (!canUncrossNumber(bonusRowState.crossed, number)) return state;
      newCrossed = bonusRowState.crossed.slice(0, -1);
    } else {
      if (!canCrossBigPointsBonus(state.mySheet, rowId, number)) return state;
      newCrossed = [...bonusRowState.crossed, number];
    }

    return {
      ...state,
      mySheet: {
        ...state.mySheet,
        bonusRows: {
          ...state.mySheet.bonusRows,
          [rowId]: {
            ...bonusRowState,
            crossed: newCrossed,
          },
        },
      },
    };
  }
  // Standard color row crossing
  const currentRow = state.mySheet[color];
  if (currentRow.isLocked) return state;

  const rowDef = rows.find((r) => r.id === color);
  if (!rowDef) return state;

  const rowNumbers = rowDef.cells.map((c) => c.number);
  const cell = rowDef.cells.find((c) => c.number === number);
  const isAlreadyCrossed = currentRow.crossed.includes(number);
  const subCrossed = currentRow.subCrossed || [];
  const isAlreadySubCrossed = subCrossed.includes(number);

  // Double Sub Variant Cycle Handling (1st tap: cross main, 2nd tap: check sub, 3rd tap: uncross both/reset)
  if (currentSheetType === 'double_sub' && cell?.hasSubBox) {
    if (!isAlreadyCrossed) {
      // Tap 1: Cross main box
      if (!canCrossInRow(rowDef, currentRow, number, currentSheetType)) {
        return state;
      }
      const isLock = canLockRow(rowDef, currentRow, number, currentSheetType);
      return {
        ...state,
        mySheet: {
          ...state.mySheet,
          [color]: {
            ...currentRow,
            crossed: [...currentRow.crossed, number],
            isLocked: isLock ? true : currentRow.isLocked,
          },
        },
      };
    } else if (!isAlreadySubCrossed) {
      // Tap 2: Check the sub-box
      return {
        ...state,
        mySheet: {
          ...state.mySheet,
          [color]: {
            ...currentRow,
            subCrossed: [...subCrossed, number],
          },
        },
      };
    } else {
      // Tap 3: Reset both back to uncrossed if rightmost, or toggle sub-box off
      const canUncrossMain = canUncrossNumber(currentRow.crossed, number);
      if (canUncrossMain) {
        return {
          ...state,
          mySheet: {
            ...state.mySheet,
            [color]: {
              ...currentRow,
              crossed: currentRow.crossed.slice(0, -1),
              subCrossed: subCrossed.filter((n) => n !== number),
              isLocked: false,
            },
          },
        };
      } else {
        const withoutSub = {
          ...currentRow,
          subCrossed: subCrossed.filter((n) => n !== number),
        };
        if (lacksCrossesForLock(rowDef, withoutSub, currentSheetType)) return state;
        return { ...state, mySheet: { ...state.mySheet, [color]: withoutSub } };
      }
    }
  }

  let newCrossed: number[];
  let newIsLocked: boolean = currentRow.isLocked;

  if (isAlreadyCrossed) {
    if (!canUncrossNumber(currentRow.crossed, number)) {
      return state;
    }
    newCrossed = currentRow.crossed.slice(0, -1);
  } else {
    if (!canCrossInRow(rowDef, currentRow, number, currentSheetType)) {
      return state;
    }

    if (canLockRow(rowDef, currentRow, number, currentSheetType)) {
      newIsLocked = true;
    }

    newCrossed = [...currentRow.crossed, number];
  }

  let updatedSheet: PlayerSheet = {
    ...state.mySheet,
    [color]: {
      ...currentRow,
      crossed: newCrossed,
      isLocked: newIsLocked,
    },
  };

  // 1. Connected Chains Variant: Auto-cross connected partner cell if allowed
  if (currentSheetType === 'connected_chains' && !isAlreadyCrossed) {
    const chainCell = rowDef.cells.find((c) => c.number === number);
    if (chainCell?.chainId) {
      rows.forEach((otherRowDef) => {
        if (otherRowDef.id === color) return;
        const partnerCell = otherRowDef.cells.find((c) => c.chainId === chainCell.chainId);
        if (partnerCell) {
          const partnerColor = otherRowDef.defaultColor;
          const partnerRow = updatedSheet[partnerColor];

          if (
            !partnerRow.isLocked &&
            canCrossInRow(otherRowDef, partnerRow, partnerCell.number, currentSheetType)
          ) {
            const partnerIsLock = canLockRow(
              otherRowDef,
              partnerRow,
              partnerCell.number,
              currentSheetType,
            );
            updatedSheet = {
              ...updatedSheet,
              [partnerColor]: {
                ...partnerRow,
                crossed: [...partnerRow.crossed, partnerCell.number],
                isLocked: partnerIsLock ? true : partnerRow.isLocked,
              },
            };
          }
        }
      });
    }
  }

  // 2. Bonus Variant: Activate real bonus effects
  if (currentSheetType === 'bonus' && !isAlreadyCrossed) {
    const bonusCell = rowDef.cells.find((c) => c.number === number);
    if (bonusCell?.bonusEffect) {
      if (bonusCell.bonusEffect.type === 'self_cross') {
        // Auto-cross next eligible number in the same row
        const nextNum = rowNumbers.find((n) =>
          canCrossInRow(rowDef, updatedSheet[color], n, currentSheetType),
        );
        if (nextNum !== undefined) {
          const isNextLock = canLockRow(rowDef, updatedSheet[color], nextNum, currentSheetType);
          updatedSheet = {
            ...updatedSheet,
            [color]: {
              ...updatedSheet[color],
              crossed: [...updatedSheet[color].crossed, nextNum],
              isLocked: isNextLock ? true : updatedSheet[color].isLocked,
            },
          };
        }
      } else if (bonusCell.bonusEffect.type === 'partner_cross') {
        // Auto-cross next eligible number in partner color row
        const targetColor = bonusCell.bonusEffect.targetColor;
        const targetRowDef = rows.find((r) => r.id === targetColor);
        const targetRowState = updatedSheet[targetColor];
        // Legacy sheets (no map): an already crossed partner cell counts as applied.
        const legacyApplied =
          updatedSheet.partnerCrosses === undefined && targetRowState.crossed.length > 0;
        if (targetRowDef && !targetRowState.isLocked && !legacyApplied) {
          const nextTargetNum = targetRowDef.cells
            .map((c) => c.number)
            .find((n) => canCrossInRow(targetRowDef, targetRowState, n, currentSheetType));
          if (nextTargetNum !== undefined) {
            const isTargetLock = canLockRow(
              targetRowDef,
              targetRowState,
              nextTargetNum,
              currentSheetType,
            );
            updatedSheet = {
              ...updatedSheet,
              [targetColor]: {
                ...targetRowState,
                crossed: [...targetRowState.crossed, nextTargetNum],
                isLocked: isTargetLock ? true : targetRowState.isLocked,
              },
              partnerCrosses: {
                ...updatedSheet.partnerCrosses,
                [`${color}:${number}`]: nextTargetNum,
              },
            };
          }
        }
      } else if (bonusCell.bonusEffect.type === 'shield') {
        // Gain an active shield to absorb future misses, unless it only replaces a used one
        const debt = updatedSheet.shieldDebt || 0;
        updatedSheet =
          debt > 0
            ? { ...updatedSheet, shieldDebt: debt - 1 }
            : { ...updatedSheet, shields: (updatedSheet.shields || 0) + 1 };
      }
    }
  }

  // 3. Uncross: revert bonus-variant effects so they cannot be farmed
  if (currentSheetType === 'bonus' && isAlreadyCrossed) {
    const effect = cell?.bonusEffect;
    if (effect?.type === 'shield') {
      const shields = updatedSheet.shields || 0;
      updatedSheet =
        shields > 0
          ? { ...updatedSheet, shields: shields - 1 }
          : { ...updatedSheet, shieldDebt: (updatedSheet.shieldDebt || 0) + 1 };
    } else if (effect?.type === 'partner_cross') {
      const key = `${color}:${number}`;
      const added = updatedSheet.partnerCrosses?.[key];
      if (added !== undefined) {
        const target = updatedSheet[effect.targetColor];
        const targetCrossed = target.crossed.filter((n) => n !== added);
        const targetDef = rows.find((r) => r.id === effect.targetColor);
        const left = { ...target, crossed: targetCrossed };
        if (targetDef && lacksCrossesForLock(targetDef, left, currentSheetType)) return state;
        const rest = Object.fromEntries(
          Object.entries(updatedSheet.partnerCrosses ?? {}).filter(([k]) => k !== key),
        );
        updatedSheet = {
          ...updatedSheet,
          [effect.targetColor]: openRow(left),
          partnerCrosses: rest,
        };
      }
    }
  }

  // 4. Big Points: drop bonus crosses that lost their supporting cell
  if (currentSheetType === 'big_points' && isAlreadyCrossed && updatedSheet.bonusRows) {
    const bonusRows = { ...updatedSheet.bonusRows };
    for (const id of Object.keys(bonusRows)) {
      const kept = bonusRows[id].crossed.filter((n) => {
        const pair: RowColor[] = id === 'bonus_red_yellow' ? ['red', 'yellow'] : ['green', 'blue'];
        return pair.some((c) => updatedSheet[c].crossed.includes(n));
      });
      bonusRows[id] = { ...bonusRows[id], crossed: kept };
    }
    updatedSheet = { ...updatedSheet, bonusRows };
  }

  return {
    ...state,
    mySheet: updatedSheet,
  };
}
