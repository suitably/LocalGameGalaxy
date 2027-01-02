/**
 * Deck actions: shuffle, draw, return to deck [ID: LOGIC-TABLETOP-DECK-REDUCER]
 */
import { shuffled } from '../rng';
import type { TabletopWidget, CardWidget, DeckWidget, HolderWidget } from '../types';
import { applyLayout, layoutHolderChildren } from '../holderLayout';
import { isHandHolderWidget } from '../handHolder';
import { pileOfHolder } from '../holderPile';
import { removeFromHolderAndUpdateHand } from './holderMembership';
import { removeFromDecks, setRemainingCards, withCardIds } from './deckMembership';
import type { TabletopAction, TabletopGameState } from '../tabletopReducer';

export type DeckAction = Extract<
  TabletopAction,
  { type: 'SHUFFLE_DECK' | 'DRAW_CARD' | 'RETURN_CARD_TO_DECK' }
>;

/** Stacking order of a card that left its deck. */
const DRAWN_Z = 2000000;

/** Adds `card` to `deck` and marks it as a pile member (mutates the widget map). */
export function placeCardInDeck(
  widgets: Record<string, TabletopWidget>,
  deck: DeckWidget,
  card: CardWidget,
  cardId: string,
) {
  removeFromDecks(widgets, cardId, deck.id);
  const newCardIds = deck.cardIds.includes(cardId) ? deck.cardIds : [...deck.cardIds, cardId];

  widgets[deck.id] = {
    ...deck,
    cardIds: newCardIds,
    cardCount: newCardIds.length,
    ...(deck.isPile
      ? {
          frontContent: card.frontContent,
          backContent: card.backContent,
          faceObjects: card.faceObjects,
          backFaceObjects: card.backFaceObjects,
        }
      : {}),
  };

  widgets[cardId] = {
    ...card,
    parent: undefined,
    inPile: true,
    pileId: deck.id,
    faceUp: deck.faceUp ?? false,
    activeFace: deck.activeFace ?? 0,
    x: deck.x,
    y: deck.y,
    zIndex: deck.zIndex,
  };
}

/** Whether `order` holds exactly the cards of `base`. */
function isSameCards(order: string[], base: string[]): boolean {
  if (order.length !== base.length) return false;
  const counts = new Map<string, number>();
  for (const id of base) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const id of order) {
    const n = counts.get(id);
    if (!n) return false;
    counts.set(id, n - 1);
  }
  return true;
}

export function deckReducer(state: TabletopGameState, action: DeckAction): TabletopGameState {
  switch (action.type) {
    case 'SHUFFLE_DECK': {
      const widget = state.game.widgets[action.payload.deckId];
      if (!widget || widget.type !== 'deck') return state;
      const deck = widget as DeckWidget;

      const base = action.payload.newCardIds ?? deck.cardIds;
      // The host decides the order (`hostActions.ts`); a phone's optimistic copy shuffles itself.
      const order = action.payload.order;
      const newIds = order && isSameCards(order, base) ? [...order] : shuffled(base, Math.random);

      return {
        ...state,
        game: {
          ...state.game,
          widgets: {
            ...state.game.widgets,
            [deck.id]: {
              ...withCardIds(deck, newIds, state.game.widgets),
              shuffleCount: (deck.shuffleCount ?? 0) + 1,
            },
          },
        },
      };
    }

    case 'DRAW_CARD': {
      const deckWidget = state.game.widgets[action.payload.deckId];
      if (!deckWidget || deckWidget.type !== 'deck') return state;
      const deck = deckWidget as DeckWidget;
      if (deck.cardIds.length === 0) return state;

      const drawnCardId = action.payload.cardId || deck.cardIds[deck.cardIds.length - 1];
      if (!deck.cardIds.includes(drawnCardId)) return state;
      const remainingDeckIds = deck.cardIds.filter((id) => id !== drawnCardId);

      const widgets: Record<string, TabletopWidget> = { ...state.game.widgets };
      const { targetHolderId, position } = action.payload;
      const target = targetHolderId && !position ? widgets[targetHolderId] : undefined;
      // A holder with a pile passes the card on to it, as for a dropped card.
      const pile =
        target?.type === 'holder' ? pileOfHolder(widgets, target as HolderWidget) : target;
      // Routine files and phones name the target freely: only a holder or another deck takes a card.
      if (targetHolderId && !position && (pile || target?.type !== 'holder')) {
        const drawn = widgets[drawnCardId];
        if (pile?.type !== 'deck' || pile.id === deck.id || drawn?.type !== 'card') return state;
        placeCardInDeck(widgets, pile as DeckWidget, drawn as CardWidget, drawnCardId);
        return { ...state, game: { ...state.game, widgets } };
      }

      setRemainingCards(widgets, deck, remainingDeckIds);

      const card = widgets[drawnCardId] as CardWidget | undefined;
      const topZ = Math.max(0, ...Object.values(widgets).map((w) => w.zIndex || 0));
      const faceUp = position ? (action.payload.faceUp ?? true) : true;
      /** The drawn card outside its deck, on the side it shows. */
      const place = (x: number, y: number, zIndex: number, parent?: string) => {
        if (!card) return;
        widgets[drawnCardId] = {
          ...card,
          parent,
          x,
          y,
          inPile: false,
          pileId: undefined,
          faceUp,
          activeFace: faceUp ? 1 : 0,
          zIndex,
        };
      };

      const holder = (target ?? Object.values(widgets).find(isHandHolderWidget)) as
        HolderWidget | undefined;
      if (position) {
        // Laid on the table, a card goes on top of what lies there (a layout overlaps in order).
        place(position.x, position.y, Math.max(DRAWN_Z, topZ + 1));
      } else if (holder) {
        // The holder the card goes into: `childIds` and `parent` always change together.
        const index = holder.childIds.length;
        const filled = { ...holder, childIds: [...holder.childIds, drawnCardId] };
        widgets[holder.id] = filled;
        // Where the card starts in a holder without a layout (game board); a layout moves it.
        const spread = Math.min(30, (holder.width - 40) / (index + 1));
        place(holder.x + 10 + index * spread, holder.y + 10, topZ + 1, holder.id);
        applyLayout(widgets, layoutHolderChildren(filled, widgets, drawnCardId), holder.id);
      } else {
        const { width, height } = state.game.table;
        place(
          Math.round(width / 2 - (card?.width || 80) / 2),
          Math.round(height - (card?.height || 120) - 30),
          DRAWN_Z,
        );
      }

      return {
        ...state,
        game: {
          ...state.game,
          widgets,
        },
      };
    }

    case 'RETURN_CARD_TO_DECK': {
      const { cardId, deckId } = action.payload;
      const deckWidget = state.game.widgets[deckId];
      if (!deckWidget || deckWidget.type !== 'deck') return state;
      const deck = deckWidget as DeckWidget;
      const card = state.game.widgets[cardId] as CardWidget | undefined;
      if (!card || card.type !== 'card') return state;

      const widgets = { ...state.game.widgets };
      removeFromHolderAndUpdateHand(widgets, cardId);

      placeCardInDeck(widgets, deck, card, cardId);

      return {
        ...state,
        game: {
          ...state.game,
          widgets,
        },
      };
    }
  }
}
