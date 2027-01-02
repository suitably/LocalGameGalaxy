/** #2700: a piece taken from a bag into a holder belongs to it and lies there like a dropped one. */
import { describe, expect, it } from 'vitest';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import type { BagWidget, HolderWidget, TabletopWidget } from '../types';
import { button, hand, run, table, wid } from './routineFixture';

const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
const size = { width: 60, height: 50 };
const holder = (extra: Record<string, unknown>) =>
  wid('h', { type: 'holder', x: 400, y: 400, childIds: [], isHand: false, ...extra });
const pieces = (type = 'token') => ids.map((id) => wid(id, { type, ...size }));
const play = (actions: TabletopAction[], from: TabletopGameState) =>
  actions.reduce(tabletopReducer, from);
const placed = (s: TabletopGameState) =>
  ids.map((id) => {
    const { x, y, zIndex, parent } = s.game.widgets[id];
    return { x, y, zIndex, parent };
  });
const childIds = (s: TabletopGameState, id = 'h') => (s.game.widgets[id] as HolderWidget).childIds;

/** The same five pieces, in the same order, from each kind of bag. */
const bags: Record<string, (type?: string) => TabletopWidget[]> = {
  infinite: (type = 'token') => [
    wid('bag', { type: 'bag', isInfinite: true, templateWidget: wid('t', { type, ...size }) }),
  ],
  finite: (type) => [
    wid('bag', { type: 'bag', itemIds: [...ids].reverse(), itemCount: 5 }),
    ...pieces(type),
  ],
};
const taken = (kind: string, h: TabletopWidget, type?: string) =>
  play(
    ids.map((spawnedId) => ({
      type: 'DRAW_FROM_BAG',
      payload: { bagId: 'bag', targetHolderId: 'h', spawnedId },
    })),
    table([h, ...bags[kind](type)]),
  );
const dropped = (h: TabletopWidget, type?: string) =>
  play(
    ids.map((widgetId) => ({ type: 'SNAP_TO_HOLDER', payload: { widgetId, holderId: 'h' } })),
    table([h, ...pieces(type)]),
  );

describe.each(['infinite', 'finite'])('DRAW_FROM_BAG into a holder (#2700), %s bag', (kind) => {
  it.each(['stack', 'fan', 'grid'])('places a piece like a dropped one: %s', (layout) => {
    const h = holder({ layout, width: 400, height: 260 });
    const s = taken(kind, h);
    expect(placed(s)).toEqual(placed(dropped(h)));
    expect(childIds(s)).toEqual(ids);
    expect(s.game.widgets.p5.parent).toBe('h');
  });

  it.each(['stack', 'fan', 'grid', undefined])('keeps pieces in a narrow holder: %s', (layout) => {
    for (const { x, y } of placed(taken(kind, holder({ layout, width: 64, height: 56 })))) {
      expect(x).toBeGreaterThanOrEqual(400);
      expect(y).toBeGreaterThanOrEqual(400);
      expect(x + size.width).toBeLessThanOrEqual(464);
      expect(y + size.height).toBeLessThanOrEqual(456);
    }
  });

  it('a card taken into a hand lies and shows its face like a dropped one', () => {
    const h = holder({ isHand: true, ownerSeat: 0, layout: 'grid', width: 400, height: 260 });
    const s = taken(kind, h, 'card');
    expect(placed(s)).toEqual(placed(dropped(h, 'card')));
    expect(s.game.widgets.p1).toMatchObject({ faceUp: true, activeFace: 1, parent: 'h' });
  });

  it('a group drag leaves the piece in its holder', () => {
    const s = taken(kind, holder({ layout: 'grid', width: 400, height: 260 }));
    const moved = play([{ type: 'MOVE_WIDGETS', payload: { ids, dx: 50, dy: 50 } }], s);
    expect(placed(moved)).toEqual(placed(s));
    expect(childIds(moved)).toEqual(ids);
  });

  it('a position or a target that is no holder puts the piece on the table', () => {
    const at = (payload: { targetHolderId: string; position?: { x: number; y: number } }) =>
      play(
        [{ type: 'DRAW_FROM_BAG', payload: { bagId: 'bag', spawnedId: 'p1', ...payload } }],
        table([holder({}), wid('counter', { type: 'counter', value: 0 }), ...bags[kind]()]),
      );
    const placedAt = at({ targetHolderId: 'h', position: { x: 7, y: 8 } });
    expect(placedAt.game.widgets.p1).toMatchObject({ x: 7, y: 8 });
    expect(placedAt.game.widgets.p1.parent).toBeUndefined();
    expect(childIds(placedAt)).toEqual([]);
    expect(at({ targetHolderId: 'counter' }).game.widgets.p1).toMatchObject({ x: 26, y: 0 });
  });
});

describe('taking from a finite bag', () => {
  it('a routine step fills the holder and empties the bag', () => {
    const start = table([
      ...bags.finite(),
      hand('hand', 0),
      button('b', [{ op: 'TAKE_FROM_BAG', bag: 'bag', count: 2, to: 'hand' }]),
    ]);
    const s = tabletopReducer(start, run('b'));
    expect(childIds(s, 'hand')).toEqual(['p1', 'p2']);
    expect(s.game.widgets.p1.parent).toBe('hand');
    expect(s.game.widgets.bag as BagWidget).toMatchObject({ itemCount: 3 });
  });

  it('a holder never goes into itself, and an id without a widget fills no holder', () => {
    const draw: TabletopAction = {
      type: 'DRAW_FROM_BAG',
      payload: { bagId: 'bag', targetHolderId: 'h' },
    };
    const bag = wid('bag', { type: 'bag', itemIds: ['gone', 'h'] });
    const first = play([draw], table([bag, holder({})]));
    expect(first.game.widgets.h).toMatchObject({ x: 26, y: 0, childIds: [] });
    expect(childIds(play([draw], first))).toEqual([]);
  });
});
