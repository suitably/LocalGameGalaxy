import { describe, expect, it } from 'vitest';
import {
  applyLayout,
  CHILD_Z_OFFSET,
  FAN_PADDING,
  GRID_CELL_HEIGHT,
  GRID_CELL_WIDTH,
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
  it('wraps grid children into rows', () => {
    // width 200 -> 2 columns of 84
    const ids = ['a', 'b', 'c'];
    const h = holder({ layout: 'grid', childIds: ids });
    const w = map(...ids.map((i) => card(i)));
    const c = layoutHolderChildren(h, w, 'c').c;
    expect(c.x).toBe(160 + 0 * GRID_CELL_WIDTH);
    expect(c.y).toBe(290 + GRID_CELL_HEIGHT);
    const b = layoutHolderChildren(h, w, 'b').b;
    expect(b.x).toBe(160 + GRID_CELL_WIDTH);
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
