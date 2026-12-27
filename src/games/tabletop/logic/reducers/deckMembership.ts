/**
 * Taking a card out of the deck that lists it [ID: LOGIC-TABLETOP-DECK-MEMBERSHIP]
 */
import type { CardWidget, DeckWidget, TabletopWidget } from '../types';
import type { StackDeck } from './stackReducer';

/** `deck` holding only `cardIds`; a pile shows the faces of its new top card. */
export function withCardIds(
  deck: DeckWidget,
  cardIds: string[],
  widgets: Record<string, TabletopWidget>,
): DeckWidget {
  const next: DeckWidget = { ...deck, cardIds, cardCount: cardIds.length };
  if (!deck.isPile) return next;
  if (cardIds.length === 0) return { ...next, frontContent: undefined, faceObjects: undefined };
  const top = widgets[cardIds[cardIds.length - 1]] as CardWidget | undefined;
  if (!top) return next;
  return {
    ...next,
    frontContent: top.frontContent,
    backContent: top.backContent,
    faceObjects: top.faceObjects,
    backFaceObjects: top.backFaceObjects,
  };
}

/**
 * Writes the cards left in `deck` after one was taken (mutates the widget map). A stack that play
 * made (`adHoc`) dissolves: its last card lies loose where the stack was, an empty one is gone.
 */
export function setRemainingCards(
  widgets: Record<string, TabletopWidget>,
  deck: DeckWidget,
  cardIds: string[],
) {
  if (!(deck as StackDeck).adHoc || cardIds.length > 1) {
    widgets[deck.id] = withCardIds(deck, cardIds, widgets);
    return;
  }
  delete widgets[deck.id];
  const last = widgets[cardIds[0]];
  if (last?.type !== 'card') return;
  widgets[last.id] = {
    ...last,
    inPile: false,
    pileId: undefined,
    x: deck.x,
    y: deck.y,
    zIndex: deck.zIndex,
    rotation: deck.rotation,
    faceUp: deck.faceUp ?? false,
    activeFace: deck.activeFace ?? 0,
  } as CardWidget;
}

/**
 * A card is in one place: drops `cardId` from every deck but `keepDeckId` and clears its pile
 * flags (mutates the widget map).
 */
export function removeFromDecks(
  widgets: Record<string, TabletopWidget>,
  cardId: string,
  keepDeckId?: string,
) {
  let removed = false;
  for (const [wId, w] of Object.entries(widgets)) {
    if (w.type !== 'deck' || wId === keepDeckId) continue;
    const deck = w as DeckWidget;
    if (!deck.cardIds?.includes(cardId)) continue;
    const cardIds = deck.cardIds.filter((id) => id !== cardId);
    setRemainingCards(widgets, deck, cardIds);
    removed = true;
  }
  const card = widgets[cardId];
  if (removed && card?.type === 'card') {
    widgets[cardId] = { ...card, inPile: false, pileId: undefined } as CardWidget;
  }
}
