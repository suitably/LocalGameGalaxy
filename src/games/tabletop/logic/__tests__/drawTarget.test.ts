/** #1727: `DRAW_CARD` / `DRAW_FROM_BAG` with a target that is no holder. */
import { describe, expect, it } from 'vitest';
import { tabletopReducer } from '../tabletopReducer';
import type { DeckWidget, HolderWidget } from '../types';
import { button, hand, run, table, wid } from './routineFixture';

const content = (value: string) => ({ type: 'text', value });
const card = (id: string, extra = {}) =>
  wid(id, { type: 'card', frontContent: content(id), backContent: content('back'), ...extra });

const start = () =>
  table([
    wid('d', { type: 'deck', cardIds: ['a', 'b'], cardCount: 2 }),
    wid('pile', { type: 'deck', cardIds: [], cardCount: 0, isPile: true, faceUp: true, x: 500 }),
    card('a', { inPile: true, pileId: 'd' }),
    card('b', { inPile: true, pileId: 'd' }),
    hand('h0', 0),
    wid('counter', { type: 'counter', value: 0 }),
    button('toPile', [{ op: 'DRAW', deck: 'd', to: 'pile' }]),
    button('typo', [{ op: 'DRAW', deck: 'd', to: 'counter' }]),
    wid('bag', { type: 'bag', isInfinite: true, templateWidget: wid('t', { type: 'token' }) }),
  ]);
const draw = (targetHolderId: string) =>
  tabletopReducer(start(), { type: 'DRAW_CARD', payload: { deckId: 'd', targetHolderId } });

describe('drawing into something that is no holder', () => {
  it('a deck as target takes the card on top, also from a routine', () => {
    for (const s of [draw('pile'), tabletopReducer(start(), run('toPile'))]) {
      expect((s.game.widgets.d as DeckWidget).cardIds).toEqual(['a']);
      expect(s.game.widgets.pile).toMatchObject({ cardIds: ['b'], frontContent: content('b') });
      expect(s.game.widgets.b).toMatchObject({ pileId: 'pile', faceUp: true, x: 500 });
    }
  });

  it('any other or unknown target draws nothing', () => {
    const before = start();
    for (const target of ['counter', 'a', 'd', 'nope']) {
      expect(draw(target).game.widgets).toEqual(before.game.widgets);
    }
    expect(tabletopReducer(start(), run('typo')).game.widgets).toEqual(before.game.widgets);
  });

  it('a holder still takes the card, and a position still wins over the target', () => {
    expect((draw('h0').game.widgets.h0 as HolderWidget).childIds).toEqual(['b']);
    const placed = tabletopReducer(start(), {
      type: 'DRAW_CARD',
      payload: { deckId: 'd', targetHolderId: 'counter', position: { x: 7, y: 8 } },
    });
    expect(placed.game.widgets.b).toMatchObject({ x: 7, y: 8, inPile: false });
  });

  it('a bag puts its piece next to itself instead of into a non-holder', () => {
    const s = tabletopReducer(start(), {
      type: 'DRAW_FROM_BAG',
      payload: { bagId: 'bag', targetHolderId: 'counter', spawnedId: 'new' },
    });
    expect(s.game.widgets.new).toMatchObject({ x: 26, y: 0 });
    expect(s.game.widgets.counter).not.toHaveProperty('childIds');
  });
});
