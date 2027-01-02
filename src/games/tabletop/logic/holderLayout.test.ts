import { describe, expect, it } from 'vitest';
import {
  applyLayout,
  CHILD_Z_OFFSET,
  FAN_PADDING,
  layoutHolderChildren,
  STACK_OFFSET,
} from './holderLayout';
import type { HolderWidget, TabletopWidget } from './types';

const holder = (over: Record<string, unknown>) =>
  ({
    id: 'h',
    type: 'holder',
    x: 100,
    y: 200,
    width: 200,
    height: 300,
    zIndex: 5,
    childIds: [],
    label: 'Pile',
    ...over,
  }) as unknown as HolderWidget;
const card = (id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    type: 'card',
    x: 0,
    y: 0,
    width: 80,
    height: 120,
    zIndex: 0,
    ...over,
  }) as unknown as TabletopWidget;
const map = (...ws: TabletopWidget[]) => Object.fromEntries(ws.map((w) => [w.id, w]));

describe('layoutHolderChildren', () => {
  it('centres the first card of a stack and offsets later ones', () => {
    const h = holder({ layout: 'stack', childIds: ['a', 'b'] });
    const w = map(card('a'), card('b'));
    expect(layoutHolderChildren(h, w, 'a').a).toEqual({
      x: 100 + 60,
      y: 200 + 90,
      zIndex: 5 + CHILD_Z_OFFSET,
    });
    const b = layoutHolderChildren(h, w, 'b').b;
    expect(b.x).toBe(160 + STACK_OFFSET);
    expect(b.y).toBe(290 + STACK_OFFSET);
  });
  describe('grid', () => {
    const grid = (width: number, height: number, cards: TabletopWidget[]) => {
      const h = holder({ layout: 'grid', width, height, childIds: cards.map((c) => c.id) });
      const l = layoutHolderChildren(h, map(...cards), cards[cards.length - 1].id);
      return cards.map((c) => ({ ...l[c.id], width: c.width, height: c.height }));
    };
    const cards = (count: number) => Array.from({ length: count }, (_, i) => card(`c${i}`));

    it.each([
      [400, 260, 8],
      [400, 260, 30],
      [200, 260, 4],
      [200, 300, 7],
      [120, 160, 5],
      [84, 120, 2],
      [80, 120, 2],
    ])('keeps every card inside a holder of %i x %i with %i cards (#2687)', (w, h, count) => {
      for (const c of grid(w, h, cards(count))) {
        expect(c.x).toBeGreaterThanOrEqual(100);
        expect(c.y).toBeGreaterThanOrEqual(200);
        expect(c.x + c.width).toBeLessThanOrEqual(100 + w);
        expect(c.y + c.height).toBeLessThanOrEqual(200 + h);
      }
    });
    it('wraps into rows and shares the free space on both sides', () => {
      // 200 x 300: 2 columns and 2 rows, 36 and 56 px free
      expect(grid(200, 300, cards(3)).map((c) => [c.x, c.y])).toEqual([
        [118, 228],
        [202, 228],
        [118, 352],
      ]);
    });
    it('moves the rows closer together when there are more than fit, later cards on top', () => {
      const l = grid(200, 300, cards(8));
      expect([0, 2, 4, 6].map((i) => l[i].y)).toEqual([200, 260, 320, 380]);
      expect(l.map((c) => c.zIndex)).toEqual([15, 16, 17, 18, 19, 20, 21, 22]);
    });
    it('puts a card in a holder smaller than itself at the top left corner', () => {
      expect(grid(60, 90, cards(2)).map((c) => [c.x, c.y])).toEqual([
        [100, 200],
        [100, 200],
      ]);
    });
    it('makes the cells as large as the largest child', () => {
      const l = grid(200, 300, [card('a', { width: 96, height: 140 }), card('b')]);
      // 2 columns of 96 + 4 px, the smaller card in the middle of its cell
      expect(l.map((c) => [c.x, c.y])).toEqual([
        [102, 208],
        [210, 218],
      ]);
    });
    it('skips listed children that are gone and never lowers a child', () => {
      const h = holder({ layout: 'grid', childIds: ['ghost', 'a', 'b'] });
      const l = layoutHolderChildren(h, map(card('a', { zIndex: 99 }), card('b')), 'b');
      expect(Object.keys(l)).toEqual(['a', 'b']);
      expect([l.a.x, l.a.zIndex, l.b.zIndex]).toEqual([118, 99, 100]);
    });
  });
  it('never lowers a child that is already above the holder', () => {
    const h = holder({ layout: 'stack', childIds: ['a'] });
    expect(layoutHolderChildren(h, map(card('a', { zIndex: 99 })), 'a').a.zIndex).toBe(99);
  });
  it('lays a fan out with a minimum spread and padding', () => {
    const h = holder({ layout: 'fan', childIds: ['a', 'b', 'c'], width: 300 });
    const l = layoutHolderChildren(h, map(card('a'), card('b'), card('c')), 'c');
    // available = 300-80-32 = 188 -> spread min(96, 94) = 94
    expect(l.a.x).toBe(100 + FAN_PADDING);
    expect(l.b.x - l.a.x).toBe(94);
    expect(l.c.zIndex).toBe(5 + CHILD_Z_OFFSET + 2);
  });
  it.each([
    ['fan', 120, 124, 80],
    ['fan', 400, 160, 80],
    ['fan', 200, 130, 96],
    ['fan', 80, 120, 80],
    ['stack', 120, 124, 80],
    ['stack', 80, 120, 80],
  ])('keeps every card of a %s inside %i x %i (#2695)', (layout, width, height, cardWidth) => {
    const cards = Array.from({ length: 20 }, (_, i) => card(`c${i}`, { width: cardWidth }));
    const h = holder({ layout, width, height, childIds: cards.map((c) => c.id) });
    for (const c of cards) {
      const { x, y } = layoutHolderChildren(h, map(...cards), c.id)[c.id];
      expect(x).toBeGreaterThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(200);
      expect(x + cardWidth).toBeLessThanOrEqual(100 + width);
      expect(y + 120).toBeLessThanOrEqual(200 + height);
    }
  });
  it('clamps a dropped child inside a holder with no known layout', () => {
    const h = holder({ childIds: ['a'] });
    const l = layoutHolderChildren(h, map(card('a', { x: 1000, y: -50 })), 'a');
    expect(l.a.x).toBe(100 + (200 - 80));
    expect(l.a.y).toBe(200);
  });
});

describe('applyLayout', () => {
  it('writes positions, sets parent and skips unknown ids', () => {
    const w = map(card('a'));
    applyLayout(w, { a: { x: 1, y: 2, zIndex: 3 }, ghost: { x: 0, y: 0, zIndex: 0 } }, 'h');
    expect(w.a).toMatchObject({ x: 1, y: 2, zIndex: 3, parent: 'h' });
    expect(w.ghost).toBeUndefined();
  });
  it('keeps the parent when none is given', () => {
    const w = map(card('a', { parent: 'old' }));
    applyLayout(w, { a: { x: 1, y: 2, zIndex: 3 } });
    expect((w.a as { parent?: string }).parent).toBe('old');
  });
});
