import type { TFunction } from 'i18next';
import type { RowColor, SheetCell, SheetRowDefinition } from '../logic/types';

const EFFECT_KEYS = {
  shield: 'games.qwixx.bonus_shield_title',
  self_cross: 'games.qwixx.bonus_self_title',
  partner_cross: 'games.qwixx.bonus_partner_title',
} as const;

const ROWS: RowColor[] = ['red', 'yellow', 'green', 'blue'];

/** Spoken name of a cell: colour, number and what is special about it ("Red 5, Miss shield"). */
export function cellLabel(t: TFunction, cell: SheetCell, color: RowColor, bonusRow: boolean) {
  // The cells of a bonus row belong to two colours; the row's name says which.
  const name = bonusRow ? `${cell.number}` : `${t(`games.qwixx.${color}`)} ${cell.number}`;
  return [
    name,
    cell.isDouble && t('games.qwixx.cell_double'),
    cell.isStair && t('games.qwixx.stairs'),
    cell.bonusEffect && t(EFFECT_KEYS[cell.bonusEffect.type]),
  ]
    .filter(Boolean)
    .join(', ');
}

/** Whether the colours change within the row (Gemixxt A). */
export const isMultiColourRow = (rowDef: SheetRowDefinition): boolean =>
  new Set(rowDef.cells.map((c) => c.color)).size > 1;

/** Name of a row: its colour, or its number where the colours change within the row. */
export function rowLabel(t: TFunction, rowDef: SheetRowDefinition): string {
  if (rowDef.isBonusRow) return t(`games.qwixx.${rowDef.id}`);
  const no = ROWS.indexOf(rowDef.defaultColor) + 1;
  return isMultiColourRow(rowDef)
    ? t('games.qwixx.row_no', { no })
    : t(`games.qwixx.${rowDef.defaultColor}`);
}
