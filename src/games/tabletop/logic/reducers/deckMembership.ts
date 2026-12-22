/**
 * Taking a card out of the deck that lists it [ID: LOGIC-TABLETOP-DECK-MEMBERSHIP]
 */
import type { CardWidget, DeckWidget, TabletopWidget } from '../types';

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
    widgets[wId] = withCardIds(deck, cardIds, widgets);
    removed = true;
  }
  const card = widgets[cardId];
  if (removed && card?.type === 'card') {
    widgets[cardId] = { ...card, inPile: false, pileId: undefined } as CardWidget;
  }
}
