/** #1730, #2695: a card drawn into a holder belongs to it and lies there like a snapped one. */
import { describe, expect, it } from 'vitest';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import type { HolderWidget } from '../types';
import { hand, table, wid } from './routineFixture';

const start = () =>
  table([
    wid('d', { type: 'deck', cardIds: ['a', 'b'], cardCount: 2 }),
    wid('a', { type: 'card', inPile: true, pileId: 'd' }),
    wid('b', { type: 'card', inPile: true, pileId: 'd' }),
    wid('h', { type: 'holder', x: 400, y: 400, width: 200, childIds: [], layout: 'grid' }),
    hand('hand', 0),
    wid('token', { type: 'token', x: 100, y: 100 }),
  ]);
const play = (actions: TabletopAction[], from: TabletopGameState = start()) =>
  actions.reduce(tabletopReducer, from);
const childIds = (s: TabletopGameState, id: string) =>
  (s.game.widgets[id] as HolderWidget).childIds;
const move: TabletopAction = {
  type: 'MOVE_WIDGETS',
  payload: { ids: ['b', 'token'], dx: 50, dy: 50 },
};

describe('DRAW_CARD into a holder', () => {
  it.each([
    ['h', { deckId: 'd', targetHolderId: 'h' }],
    ['hand', { deckId: 'd', targetHolderId: 'hand' }],
    ['hand', { deckId: 'd' }],
  ])('sets parent and childIds together (%s)', (holder, payload) => {
    const s = play([{ type: 'DRAW_CARD', payload }]);
    expect(childIds(s, holder)).toEqual(['b']);
    expect(s.game.widgets.b.parent).toBe(holder);
    // A group drag leaves the contents of a holder alone, as for snapped cards.
    const moved = play([move], s);
    expect(moved.game.widgets.token.x).toBe(150);
    expect(moved.game.widgets.b).toEqual(s.game.widgets.b);
    expect(childIds(moved, holder)).toEqual(['b']);
  });

  it('a card listed in a holder without a parent (older table) stays too', () => {
    const s = start();
    const held = { ...s.game.widgets.h, childIds: ['b'] } as HolderWidget;
    const card = { ...s.game.widgets.b, inPile: false };
    const old = { ...s, game: { ...s.game, widgets: { ...s.game.widgets, h: held, b: card } } };
    expect(play([move], old).game.widgets.b).toEqual(card);
  });

  it('forgets the holder once the card is back in a deck or drawn to the table', () => {
    const back = play([
      { type: 'DRAW_CARD', payload: { deckId: 'd', targetHolderId: 'h' } },
      { type: 'RETURN_CARD_TO_DECK', payload: { cardId: 'b', deckId: 'd' } },
    ]);
    expect(back.game.widgets.b.parent).toBeUndefined();
    const loose = play(
      [{ type: 'DRAW_CARD', payload: { deckId: 'd', position: { x: 10, y: 10 } } }, move],
      back,
    );
    expect(loose.game.widgets.b).toMatchObject({ x: 60, y: 60 });
  });
});

describe('DRAW_CARD uses the layout of the holder (#2695)', () => {
  const ids = ['c1', 'c2', 'c3', 'c4', 'c5'];
  const size = { type: 'card', width: 80, height: 120 };
  const holder = (extra: Record<string, unknown>) =>
    wid('h', { type: 'holder', x: 400, y: 400, childIds: [], isHand: false, ...extra });
  const deck = wid('d', { type: 'deck', x: 20, cardIds: [...ids].reverse(), cardCount: 5 });
  const cards = (extra = {}) => ids.map((id) => wid(id, { ...size, ...extra }));
  const placed = (s: TabletopGameState) =>
    ids.map((id) => {
      const { x, y, zIndex, parent } = s.game.widgets[id];
      return { x, y, zIndex, parent };
    });
  /** c1..c5 drawn one after another; the last one drawn is the first in the widget map. */
  const drawn = (h: ReturnType<typeof holder>) =>
    play(
      ids.map(() => ({ type: 'DRAW_CARD', payload: { deckId: 'd', targetHolderId: 'h' } })),
      table([deck, h, ...cards({ inPile: true, pileId: 'd' }).reverse()]),
    );
  const dropped = (h: ReturnType<typeof holder>) =>
    play(
      ids.map((widgetId) => ({ type: 'SNAP_TO_HOLDER', payload: { widgetId, holderId: 'h' } })),
      table([h, ...cards()]),
    );

  const layouts = { stack: {}, fan: {}, grid: {}, hand: { isHand: true, layout: 'grid' } };
  it.each(Object.entries(layouts))('places a drawn card like a dropped one: %s', (layout, over) => {
    const h = holder({ layout, width: 400, height: 260, ...over });
    expect(placed(drawn(h))).toEqual(placed(dropped(h)));
  });

  it.each(['stack', 'fan', 'grid', undefined])(
    'keeps drawn cards inside a narrow holder, later ones on top: %s',
    (layout) => {
      const h = holder({ layout, width: 120, height: 124 });
      const all = placed(drawn(h));
      for (const { x, y } of all) {
        expect(x).toBeGreaterThanOrEqual(400);
        expect(y).toBeGreaterThanOrEqual(400);
        expect(x + size.width).toBeLessThanOrEqual(520);
        expect(y + size.height).toBeLessThanOrEqual(524);
      }
      const z = all.map((c) => c.zIndex);
      expect(z).toEqual([...new Set(z)].sort((a, b) => a - b));
    },
  );

  it('a card dropped onto a stack of drawn ones lies on top', () => {
    const s = drawn(holder({ layout: 'stack', width: 200, height: 200 }));
    const loose = { ...s.game.widgets, x: wid('x', size) };
    const after = play([{ type: 'SNAP_TO_HOLDER', payload: { widgetId: 'x', holderId: 'h' } }], {
      ...s,
      game: { ...s.game, widgets: loose },
    });
    expect(after.game.widgets.x.zIndex).toBeGreaterThan(after.game.widgets.c5.zIndex);
  });

  it('a holder without a layout (game board) gets the card above the pieces around it', () => {
    const board = holder({ width: 400, height: 400 });
    const s = play(
      [{ type: 'DRAW_CARD', payload: { deckId: 'd', targetHolderId: 'h' } }],
      table([deck, board, ...cards(), wid('token', { type: 'token', zIndex: 90 })]),
    );
    expect(s.game.widgets.c1).toMatchObject({ x: 410, y: 410, zIndex: 91, faceUp: true });
  });
});
