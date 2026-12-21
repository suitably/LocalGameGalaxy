import type {
  PlayerSheet,
  QwixxGameState,
  DiceValues,
  QwixxSheetType,
  SheetRowDefinition,
} from './types';
import { generateUUID } from '../../../lib/uuid';
import {
  getSheetDefinition,
  generateRandomSheetRows,
  LONGO_PRESET_LUCKY_NUMBERS,
} from './sheetDefinitions';

export const createInitialSheet = (
  name = 'Player 1',
  sheetType: QwixxSheetType = 'classic',
  presetIndex = 0,
  customRows?: SheetRowDefinition[],
): PlayerSheet => {
  const sheetDef = getSheetDefinition(sheetType);
  let resolvedCustomRows = customRows;

  if (sheetType === 'random_mix' && !resolvedCustomRows) {
    resolvedCustomRows = generateRandomSheetRows();
  }

  const sheet: PlayerSheet = {
    id: generateUUID(),
    name,
    sheetType,
    presetIndex,
    customRows: resolvedCustomRows,
    red: { crossed: [], isLocked: false, subCrossed: [] },
    yellow: { crossed: [], isLocked: false, subCrossed: [] },
    green: { crossed: [], isLocked: false, subCrossed: [] },
    blue: { crossed: [], isLocked: false, subCrossed: [] },
    misses: 0,
    shields: 0,
    // Missing only on sheets saved before the field existed.
    partnerCrosses: {},
    luckyNumbers:
      sheetType === 'longo' ? LONGO_PRESET_LUCKY_NUMBERS[presetIndex || 0] || [7, 11] : undefined,
  };

  if (sheetDef.hasBonusRows && sheetDef.bonusRows) {
    sheet.bonusRows = {};
    sheetDef.bonusRows.forEach((bRow) => {
      sheet.bonusRows![bRow.id] = { crossed: [], isLocked: false, subCrossed: [] };
    });
  }

  return sheet;
};

export const INITIAL_DICE: DiceValues = {
  white1: 1,
  white2: 1,
  red: 1,
  yellow: 1,
  green: 1,
  blue: 1,
};

export const INITIAL_STATE: QwixxGameState = {
  mySheet: createInitialSheet(),
  dice: INITIAL_DICE,
  isRolling: false,
};
