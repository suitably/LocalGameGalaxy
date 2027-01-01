/**
 * Sends added cards as one pull request to the deck collection [ID: GAME-TUNETRACE-ADDITION-PR]
 */
import { NothingToChangeError } from '../../../lib/githubForkPr';
import { additionsText } from './additions';
import { sendToCollection } from './collectionPr';
import type { AddedCard, DeckAdditions } from './types';

/** Returns the address of the pull request and the cards that are in it. */
export async function sendAdditions(
  additions: readonly DeckAdditions[],
  token: string,
): Promise<{ url: string; cards: AddedCard[] }> {
  const { url, isOld, changes } = await sendToCollection({
    cards: additions,
    textOf: additionsText,
    token,
  });
  // The start screen says so instead of "submitted".
  if (isOld) throw new NothingToChangeError('The open pull request has the cards');
  return { url, cards: changes.cards };
}
