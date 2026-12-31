import { describe, expect, it } from 'vitest';
import liarsDice from '../../../../../public/games/tabletop/liars-dice.json';
import type { TabletopGameDefinition, TabletopWidget } from '../types';
import { gripCenter, gripSide } from '../zoneGrip';

const table = { width: 1000, height: 800 };
const zone = { x: 400, y: 300, width: 200, height: 100 };
const piece = (x: number, y: number, extra: object = {}) =>
  ({ id: `${x}-${y}`, type: 'token', x, y, width: 40, height: 40, ...extra }) as TabletopWidget;

describe('gripSide (#2484)', () => {
  it('lies above the zone, else at the first side without a piece', () => {
    const above = piece(480, 260);
    const right = piece(640, 330);
    const left = piece(320, 330);
    expect(gripSide(table, zone, 40, [])).toBe('top');
    expect(gripSide(table, zone, 40, [above])).toBe('right');
    expect(gripSide(table, zone, 40, [above, right])).toBe('left');
    expect(gripSide(table, zone, 40, [above, right, left])).toBe('bottom');
    expect(gripSide(table, zone, 40, [above, right, left, piece(480, 400)])).toBe('top');
  });

  it('stays on the table', () => {
    expect(gripSide(table, { ...zone, y: 10 }, 40, [])).toBe('right');
    expect(gripSide(table, { ...zone, x: 0, y: 0, width: 1000 }, 40, [])).toBe('bottom');
  });

  it('ignores the board everything lies on', () => {
    const board = piece(0, 0, { width: 1000, height: 800, pinned: true });
    expect(gripSide(table, zone, 40, [board])).toBe('top');
  });

  it("covers no button of Liar's Dice on a phone that shows the whole table", () => {
    const game = liarsDice as unknown as TabletopGameDefinition;
    const pieces = Object.values(game.widgets).filter((w) => w.type !== 'holder');
    const size = 40 / 0.244;
    for (const z of Object.values(game.hiddenZones ?? {})) {
      const c = gripCenter(z, gripSide(game.table, z, size, pieces), size);
      const [x, y] = [z.x + c.x - size / 2, z.y + c.y - size / 2];
      const covered = pieces.filter(
        (w) => w.x < x + size && w.x + w.width > x && w.y < y + size && w.y + w.height > y,
      );
      expect(covered.map((w) => w.id)).toEqual([]);
    }
  });
});
