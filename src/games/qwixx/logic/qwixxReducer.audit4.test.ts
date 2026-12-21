import { describe, expect, it } from 'vitest';
import { INITIAL_STATE, createInitialSheet, qwixxReducer } from './qwixxReducer';
import type { QwixxGameState, RowColor } from './types';

const cross = (s: QwixxGameState, color: RowColor, n: number) =>
  qwixxReducer(s, { type: 'CROSS_NUMBER', color, number: n });

describe('qwixx partner crosses of sheets saved before `partnerCrosses` (audit 4)', () => {
  it('LW-3: uncross + re-cross of a partner trigger on a legacy sheet does not farm extra crosses', () => {
    const sheet = createInitialSheet('P', 'bonus', 0);
    delete (sheet as Partial<typeof sheet>).partnerCrosses;
    // Saved by the previous version: red 8 crossed, its partner cross yellow 2 done, no map.
    let s: QwixxGameState = {
      ...INITIAL_STATE,
      mySheet: {
        ...sheet,
        red: { ...sheet.red, crossed: [8] },
        yellow: { ...sheet.yellow, crossed: [2] },
      },
    };
    expect(s.mySheet.partnerCrosses).toBeUndefined();
    s = cross(s, 'red', 8); // uncross
    s = cross(s, 'red', 8); // cross again -> one more partner cross
    expect(s.mySheet.yellow.crossed).toEqual([2]);
  });

  it('a fresh sheet with a manual yellow cross still gets the partner cross', () => {
    const sheet = createInitialSheet('P', 'bonus', 0);
    let s: QwixxGameState = {
      ...INITIAL_STATE,
      mySheet: { ...sheet, yellow: { ...sheet.yellow, crossed: [3] } },
    };
    s = cross(s, 'red', 8);
    expect(s.mySheet.yellow.crossed.length).toBe(2);
    expect(s.mySheet.partnerCrosses?.['red:8']).toBeDefined();
  });
});
