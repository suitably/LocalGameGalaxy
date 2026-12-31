/**
 * Cards of a list the user took out on this device [ID: GAME-TUNETRACE-REMOVALS]
 */
import { correctionId } from './corrections';
import type { Deck, Removal, Song } from './types';

/**
 * The decks as loaded, without the cards the user took out; those are in `removed`. A removal ends
 * by itself once the list has another song for the card.
 */
export function applyRemovals(decks: readonly Deck[], removals: readonly Removal[]): Deck[] {
  return decks.map((deck) => {
    const ids = new Map(
      removals.filter((r) => r.deck === deck.id).map(({ number, id }) => [number, id]),
    );
    if (!ids.size) return deck;
    const isRemoved = ([number, song]: [string, Song]) => ids.get(number) === correctionId(song);
    const kept = (cards: Record<string, Song>) =>
      Object.fromEntries(Object.entries(cards).filter((card) => !isRemoved(card)));
    const all = [...Object.entries(deck.incomplete ?? {}), ...Object.entries(deck.cards)];
    const removed = Object.fromEntries(all.filter(isRemoved));
    if (!Object.keys(removed).length) return deck;
    return {
      ...deck,
      cards: kept(deck.cards),
      ...(deck.incomplete && { incomplete: kept(deck.incomplete) }),
      removed,
    };
  });
}
