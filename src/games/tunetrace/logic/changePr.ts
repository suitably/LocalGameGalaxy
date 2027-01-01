/**
 * Sends all changes of a deck as one pull request to the deck collection
 * [ID: GAME-TUNETRACE-CHANGE-PR]
 */
import type { FileChanges } from './changeCsv';
import { changesText } from './changes';
import { sendToCollection } from './collectionPr';
import type { Deck, DeckChanges } from './types';

/** Returns the address of the pull request and the changes that are in it. */
export async function sendChanges(
  changes: DeckChanges,
  decks: readonly Deck[],
  token: string,
): Promise<{ url: string; changes: FileChanges }> {
  const { corrections } = changes;
  const sent = await sendToCollection({
    corrections,
    decks,
    cards: [changes],
    textOf: () => changesText(changes, decks),
    token,
  });
  return { url: sent.url, changes: sent.changes };
}
