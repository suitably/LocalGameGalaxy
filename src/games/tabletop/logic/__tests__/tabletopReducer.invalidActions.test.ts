import { describe, it, expect } from 'vitest';
import { tabletopReducer, type TabletopGameState } from '../tabletopReducer';
import type { CardWidget, CounterWidget, DeckWidget, HolderWidget } from '../types';

const card = (id: string, extra: Partial<CardWidget> = {}): CardWidget =>
  ({
    id,
    type: 'card',
    x: 0,
    y: 0,
    width: 80,
    height: 120,
    zIndex: 1,
    faceUp: false,
    rotation: 0,
    frontContent: { type: 'text', value: id },
    backContent: { type: 'text', value: 'b' },
    ...extra,
  }) as CardWidget;

const deck = (id: string, cardIds: string[]): DeckWidget =>
  ({
    id,
    type: 'deck',
    x: 100,
    y: 100,
    width: 80,
    height: 120,
    zIndex: 1,
    cardIds,
    cardCount: cardIds.length,
  }) as DeckWidget;

const holder = (id: string): HolderWidget =>
  ({
    id,
    type: 'holder',
    x: 400,
    y: 400,
    width: 300,
    height: 200,
    zIndex: 1,
    childIds: [],
  }) as unknown as HolderWidget;

const state = (widgets: Record<string, unknown>): TabletopGameState =>
  ({
    game: {
      id: 'g',
      name: 'g',
      version: '1',
      minPlayers: 1,
      maxPlayers: 4,
      supportedModes: ['local_pass_and_play'],
      table: { width: 1000, height: 800 },
      widgets,
    },
    flyingCards: [],
  }) as TabletopGameState;

describe('tabletopReducer audit', () => {
  it('DRAW_CARD ignores a card id that is not in the deck', () => {
    const s = state({
      d1: deck('d1', ['a']),
      d2: deck('d2', ['b']),
      a: card('a', { inPile: true, pileId: 'd1' }),
      b: card('b', { inPile: true, pileId: 'd2' }),
    });
    const next = tabletopReducer(s, {
      type: 'DRAW_CARD',
      payload: { deckId: 'd1', cardId: 'b', position: { x: 500, y: 500 } },
    });
    // 'b' belongs to d2: it must stay there, and d1 must not lose/gain anything.
    expect((next.game.widgets.d2 as DeckWidget).cardIds).toEqual(['b']);
    expect((next.game.widgets.b as CardWidget).inPile).toBe(true);
    expect((next.game.widgets.d1 as DeckWidget).cardIds).toEqual(['a']);
  });

  it('SNAP_TO_HOLDER of an unknown widget id does not add a ghost child', () => {
    const s = state({ h1: holder('h1') });
    const next = tabletopReducer(s, {
      type: 'SNAP_TO_HOLDER',
      payload: { widgetId: 'ghost', holderId: 'h1' },
    });
    expect((next.game.widgets.h1 as HolderWidget).childIds).toEqual([]);
  });

  it('UPDATE_COUNTER ignores a NaN delta', () => {
    const s = state({
      c1: { id: 'c1', type: 'counter', x: 0, y: 0, width: 50, height: 50, zIndex: 1, value: 5 },
    });
    const next = tabletopReducer(s, {
      type: 'UPDATE_COUNTER',
      payload: { counterId: 'c1', delta: NaN },
    });
    expect((next.game.widgets.c1 as CounterWidget).value).toBe(5);
  });
});
