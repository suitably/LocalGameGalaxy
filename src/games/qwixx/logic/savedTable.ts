/**
 * Whether the sheets kept on this device are a running game [ID: GAME-QWIXX-SAVED-TABLE]
 */
import type { PlayerSheet, RowColor } from './types';

const ROW_COLORS: RowColor[] = ['red', 'yellow', 'green', 'blue'];

const isStarted = (s: PlayerSheet) =>
  s.misses > 0 || ROW_COLORS.some((c) => s[c].crossed.length > 0);

/**
 * `mySheet` is the open sheet, `table` the sheets of all players (its entry of the open sheet may
 * be older). Four misses or two closed rows end the game.
 */
export function isRunningTable(
  mySheet: PlayerSheet,
  table: { sheets: PlayerSheet[]; activeIndex: number } | null,
): boolean {
  const others = table?.sheets.filter((_, i) => i !== table.activeIndex) ?? [];
  const sheets = [mySheet, ...others];
  const closed = ROW_COLORS.filter((c) => sheets.some((s) => s[c].isLocked));
  return sheets.some(isStarted) && closed.length < 2 && sheets.every((s) => s.misses < 4);
}
