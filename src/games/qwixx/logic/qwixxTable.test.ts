import { describe, expect, it } from 'vitest';
import { createInitialSheet, qwixxReducer, INITIAL_STATE } from './qwixxReducer';
import type { PlayerSheet, QwixxAction, RowColor } from './types';
import {
  isQwixxTable,
  isTableOver,
  openSheet,
  renameTable,
  resetTable,
  tableFromNames,
  tableScores,
  withOpenSheet,
} from './qwixxTable';

describe('qwixx sheets for several players on one device', () => {
  const template = createInitialSheet('Anna', 'classic');

  it('creates one empty sheet per name of the same type', () => {
    const table = tableFromNames(['Anna', 'Ben', 'Cem'], template);
    expect(table.sheets.map((s) => s.name)).toEqual(['Anna', 'Ben', 'Cem']);
    expect(table.sheets.every((s) => s.sheetType === 'classic')).toBe(true);
    expect(table.activeIndex).toBe(0);
    expect(isQwixxTable(table)).toBe(true);
  });

  it('new names keep every sheet and the open one (#1288)', () => {
    const table = openSheet(tableFromNames(['Anna', 'Ben'], template), template, 1)!.table;
    const renamed = renameTable(table, ['Anne', 'Benno']);
    expect(renamed.activeIndex).toBe(1);
    expect(renamed.sheets).toEqual([
      { ...table.sheets[0], name: 'Anne' },
      { ...table.sheets[1], name: 'Benno' },
    ]);
  });

  it('keeps the crosses of the open sheet when another sheet opens', () => {
    const table = tableFromNames(['Anna', 'Ben'], template);
    const state = qwixxReducer(
      { ...INITIAL_STATE, mySheet: table.sheets[0] },
      { type: 'CROSS_NUMBER', color: 'red', number: 2 },
    );
    const opened = openSheet(table, state.mySheet, 1)!;
    expect(opened.sheet.name).toBe('Ben');
    expect(opened.table.activeIndex).toBe(1);
    expect(opened.table.sheets[0].red.crossed).toEqual([2]);
    const loaded = qwixxReducer(state, { type: 'LOAD_SHEET', sheet: opened.sheet });
    expect(loaded.mySheet.name).toBe('Ben');
    expect(tableScores(opened.table, loaded.mySheet).map((s) => s.total)).toEqual([1, 0]);
    expect(openSheet(table, state.mySheet, 5)).toBeNull();
  });

  it('starts every sheet over on a new game', () => {
    const table = tableFromNames(['Anna', 'Ben'], template);
    const crossed = qwixxReducer(
      { ...INITIAL_STATE, mySheet: table.sheets[1] },
      { type: 'CROSS_NUMBER', color: 'red', number: 2 },
    ).mySheet;
    const played = withOpenSheet({ ...table, activeIndex: 1 }, crossed);
    const reset = resetTable(
      { ...played, activeIndex: 0 },
      createInitialSheet('Anna', 'big_points'),
    );
    expect(reset.sheets[1].red.crossed).toEqual([]);
    expect(reset.sheets[1].name).toBe('Ben');
    expect(reset.sheets[1].sheetType).toBe('big_points');
  });

  it('rejects a stored table with fewer than two sheets or a bad index', () => {
    expect(isQwixxTable(null)).toBe(false);
    expect(isQwixxTable({ sheets: [template], activeIndex: 0 })).toBe(false);
    expect(isQwixxTable({ sheets: [template, template], activeIndex: 2 })).toBe(false);
  });
});

describe('the end of the game on one device (#2461)', () => {
  const play = (sheet: PlayerSheet, ...actions: QwixxAction[]) =>
    actions.reduce(qwixxReducer, { ...INITIAL_STATE, mySheet: sheet }).mySheet;
  /** Five crosses, then the lock number: closes an ascending row. */
  const close = (color: RowColor): QwixxAction[] =>
    [2, 3, 4, 5, 6, 12].map((number) => ({ type: 'CROSS_NUMBER', color, number }));
  const miss: QwixxAction = { type: 'ADD_MISS' };
  const table = tableFromNames(['Anna', 'Ben'], createInitialSheet('Anna', 'classic'));
  const [anna, ben] = table.sheets;

  it('ends with two rows closed on different sheets, the open one included', () => {
    const closedRed = play(anna, ...close('red'));
    expect(isTableOver(table, closedRed)).toBe(false);
    const opened = openSheet(table, closedRed, 1)!;
    expect(isTableOver(opened.table, ben)).toBe(false);
    expect(isTableOver(opened.table, play(ben, ...close('yellow')))).toBe(true);
  });

  it('counts a row two players closed once, and not a row closed for another player', () => {
    const opened = openSheet(table, play(anna, ...close('red')), 1)!.table;
    expect(isTableOver(opened, play(ben, ...close('red')))).toBe(false);
    const closedByHand = play(ben, { type: 'LOCK_ROW', color: 'red' });
    expect(isTableOver(opened, closedByHand)).toBe(false);
  });

  it('ends with a fourth miss on any sheet and goes on when it is taken back', () => {
    const three = play(anna, miss, miss, miss);
    expect(isTableOver(table, three)).toBe(false);
    const four = play(three, miss);
    expect(isTableOver(table, four)).toBe(true);
    expect(isTableOver(openSheet(table, four, 1)!.table, ben)).toBe(true);
    expect(isTableOver(table, play(four, { type: 'REMOVE_MISS' }))).toBe(false);
  });
});
