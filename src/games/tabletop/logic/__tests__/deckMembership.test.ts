import { describe, expect, it } from 'vitest';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import { EMPTY_HISTORY, recordChange, undoStep } from '../editHistory';
import { applyGameDelta, diffGame } from '../stateDelta';
import type { CardWidget, DeckWidget, TabletopGameDefinition, TabletopWidget } from '../types';

const widget = (id: string, extra: Record<string, unknown>) =>
  ({ id, x: 100, y: 100, width: 80, height: 120, zIndex: 1, ...extra }) as TabletopWidget;

const card = (id: string, extra: Record<string, unknown> = {}) =>
  widget(id, {
    type: 'card',
    faceUp: false,
    frontContent: { type: 'text', value: id },
    backContent: { type: 'text', value: 'back' },
    ...extra,
  });

const deck = (id: string, cardIds: string[], extra: Record<string, unknown> = {}) =>
  widget(id, { type: 'deck', cardIds, cardCount: cardIds.length, ...extra });

/** `a` is listed in the deck without pile flags, `b` is a flagged pile card. */
const state = (): TabletopGameState => ({
  flyingCards: [],
  game: {
    id: 'g',
    name: 'g',
    table: { width: 1000, height: 800 },
    widgets: {
      deck: deck('deck', ['a', 'b'], { isPile: true, frontContent: { type: 'text', value: 'b' } }),
      other: deck('other', [], { x: 600 }),
      a: card('a'),
      b: card('b', { inPile: true, pileId: 'deck' }),
      hand: widget('hand', { type: 'holder', x: 400, y: 600, childIds: [] }),
      loose: card('loose', { x: 800 }),
    },
  } as unknown as TabletopGameDefinition,
});

const deckOf = (s: TabletopGameState, id = 'deck') => s.game.widgets[id] as DeckWidget;

describe('a card moved out of a deck leaves its list', () => {
  const moves: [string, TabletopAction][] = [
    ['move', { type: 'MOVE_WIDGET', payload: { id: 'b', x: 300, y: 300 } }],
    ['holder', { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'b', holderId: 'hand' } }],
    ['another deck', { type: 'SNAP_TO_HOLDER', payload: { widgetId: 'b', holderId: 'other' } }],
    ['return', { type: 'RETURN_CARD_TO_DECK', payload: { cardId: 'b', deckId: 'other' } }],
    [
      'hand play',
      { type: 'PLAY_CARD_FROM_HAND', payload: { cardId: 'b', position: { x: 300, y: 300 } } },
    ],
    [
      'supply',
      { type: 'TAKE_PIECE_FROM_SUPPLY', payload: { pieceId: 'b', targetPosition: { x: 1, y: 1 } } },
    ],
  ];

  it.each(moves)('%s', (_name, action) => {
    const before = state();
    const after = tabletopReducer(before, action);
    expect(deckOf(after).cardIds).toEqual(['a']);
    expect(deckOf(after).cardCount).toBe(1);
    expect(deckOf(after).frontContent).toEqual({ type: 'text', value: 'a' });
    expect((after.game.widgets.b as CardWidget).pileId).not.toBe('deck');

    // The delta carries both widgets to the phones, and one undo step restores the deck.
    const delta = JSON.parse(JSON.stringify(diffGame(before.game, after.game)));
    expect((applyGameDelta(before.game, delta).widgets.deck as DeckWidget).cardIds).toEqual(['a']);
    const undo = undoStep(recordChange(EMPTY_HISTORY, before.game, after.game))!;
    expect((applyGameDelta(after.game, undo.delta).widgets.deck as DeckWidget).cardIds).toEqual([
      'a',
      'b',
    ]);
  });

  it('selection move', () => {
    const after = tabletopReducer(state(), {
      type: 'MOVE_WIDGETS',
      payload: { ids: ['a'], dx: 50, dy: 0 },
    });
    expect(deckOf(after).cardIds).toEqual(['b']);
  });

  it('stacking onto a loose card', () => {
    const after = tabletopReducer(state(), {
      type: 'STACK_CARDS',
      payload: { cardId: 'a', targetId: 'loose' },
    });
    expect(deckOf(after).cardIds).toEqual(['b']);
    expect(deckOf(after, 'stack_loose').cardIds).toEqual(['loose', 'a']);
  });
});

describe('rotation is stored as 0–359', () => {
  const rotationOf = (action: TabletopAction) =>
    (tabletopReducer(state(), action).game.widgets.a as CardWidget).rotation;

  it.each<[TabletopAction, number]>([
    [{ type: 'ROTATE_CARD', payload: { cardId: 'a', deltaDegrees: -90 } }, 270],
    [{ type: 'ROTATE_WIDGETS', payload: { ids: ['a'], deltaDegrees: -45 } }, 315],
    [{ type: 'PATCH_WIDGETS', payload: { patches: { a: { rotation: 450 } as object } } }, 90],
  ])('%o', (action, expected) => {
    expect(rotationOf(action)).toBe(expected);
  });

  it('for added widgets', () => {
    const after = tabletopReducer(state(), {
      type: 'ADD_WIDGET',
      payload: { widget: card('new', { rotation: -180 }) },
    });
    expect((after.game.widgets.new as CardWidget).rotation).toBe(180);
  });
});
