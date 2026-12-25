/** #1730: a card that came into a holder by drawing belongs to it like a snapped one. */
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
