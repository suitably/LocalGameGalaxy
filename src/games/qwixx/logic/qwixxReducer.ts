import type { QwixxGameState, QwixxAction } from './types';
import { getSheetRows } from './sheetDefinitions';
import { crossNumber } from './qwixxCross';
import { lacksCrossesForLock, openRow } from './qwixxRules';
import { createInitialSheet, INITIAL_STATE } from './qwixxSheet';

export {
  calculateRowScore,
  calculateTotalScore,
  getLockNumbers,
  getRowNumbersForSheet,
  hasLockBonus,
} from './qwixxScoring';
export { canCrossInRow, canCrossNumber, canUncrossNumber } from './qwixxRules';
export { createInitialSheet, INITIAL_DICE, INITIAL_STATE } from './qwixxSheet';

export function qwixxReducer(state: QwixxGameState, action: QwixxAction): QwixxGameState {
  const currentSheetType = state.mySheet.sheetType || 'classic';
  const rows = getSheetRows(currentSheetType, state.mySheet.presetIndex, state.mySheet.customRows);

  switch (action.type) {
    case 'CROSS_NUMBER':
      return crossNumber(state, action, rows, currentSheetType);

    case 'CROSS_SUB_BOX': {
      const { color, number } = action;
      const currentRow = state.mySheet[color];
      if (currentRow.isLocked || !currentRow.crossed.includes(number)) return state;

      const subCrossed = currentRow.subCrossed || [];
      const isSubCrossed = subCrossed.includes(number);

      const newSubCrossed = isSubCrossed
        ? subCrossed.filter((n) => n !== number)
        : [...subCrossed, number];

      const rowDef = rows.find((r) => r.id === color);
      const next = { ...currentRow, subCrossed: newSubCrossed };
      if (isSubCrossed && rowDef && lacksCrossesForLock(rowDef, next, currentSheetType)) {
        return state;
      }

      return {
        ...state,
        mySheet: {
          ...state.mySheet,
          [color]: next,
        },
      };
    }

    case 'LOCK_ROW': {
      const { color } = action;
      const currentRow = state.mySheet[color];
      const rowDef = rows.find((r) => r.id === color);
      if (!rowDef) return state;

      // Always allowed: closing a row another player locked. The bonus depends on the
      // lock number being crossed (hasLockBonus), not on how the row was closed.
      if (currentRow.isLocked) return state;

      return {
        ...state,
        mySheet: {
          ...state.mySheet,
          [color]: {
            ...currentRow,
            isLocked: true,
            ...(action.byRoom && { lockedByRoom: true }),
          },
        },
      };
    }

    case 'UNLOCK_ROW': {
      const { color } = action;
      const currentRow = state.mySheet[color];
      if (!currentRow.isLocked) return state;

      return {
        ...state,
        mySheet: {
          ...state.mySheet,
          [color]: openRow(currentRow),
        },
      };
    }

    case 'ADD_MISS': {
      // If the player has active shields from bonus cells, absorb the miss!
      if (state.mySheet.shields && state.mySheet.shields > 0) {
        return {
          ...state,
          mySheet: {
            ...state.mySheet,
            shields: state.mySheet.shields - 1,
          },
        };
      }

      if (state.mySheet.misses >= 4) return state;
      return {
        ...state,
        mySheet: {
          ...state.mySheet,
          misses: state.mySheet.misses + 1,
        },
      };
    }

    case 'REMOVE_MISS': {
      if (state.mySheet.misses <= 0) return state;
      return {
        ...state,
        mySheet: {
          ...state.mySheet,
          misses: state.mySheet.misses - 1,
        },
      };
    }

    case 'CHANGE_SHEET_TYPE': {
      return {
        ...state,
        mySheet: createInitialSheet(
          state.mySheet.name,
          action.sheetType,
          action.presetIndex,
          action.customRows,
        ),
      };
    }

    case 'START_ROLL':
      return {
        ...state,
        isRolling: true,
      };

    case 'FINISH_ROLL':
      return {
        ...state,
        dice: action.dice,
        isRolling: false,
      };

    case 'LOAD_SHEET':
      return { ...state, mySheet: action.sheet };

    case 'RESET_GAME':
      return {
        ...INITIAL_STATE,
        mySheet: createInitialSheet(
          state.mySheet.name,
          currentSheetType,
          state.mySheet.presetIndex,
          state.mySheet.customRows,
        ),
      };

    default:
      return state;
  }
}
