/**
 * Sends added cards as one pull request to the deck collection [ID: GAME-TUNETRACE-ADDITION-PR]
 */
import { NothingToChangeError, openForkPullRequest } from '../../../lib/githubForkPr';
import { addToCatalogue, addToDeckCsv, additionsText, deckFileName } from './additions';
import { DECK_REPOSITORY, fetchCatalogue } from './deckSource';
import type { AddedCard, DeckAdditions } from './types';
import { fetchVideoInfos } from './videoInfo';

/** Returns the address of the pull request and the cards that are in it or in the collection. */
export async function sendAdditions(
  additions: readonly DeckAdditions[],
  token: string,
): Promise<{ url: string; cards: AddedCard[] }> {
  const offers = await fetchCatalogue();
  const decks = additions.flatMap((addition) => {
    const offer = offers.find(({ id }) => id === addition.deck);
    const { region, deck } = addition;
    const file = offer?.file ?? (region && deckFileName(region, deck));
    return file ? [{ ...addition, isNew: !offer, file }] : [];
  });
  if (!decks.length) throw new NothingToChangeError('No deck the collection can take');

  const cards = decks.flatMap((deck) => deck.cards);
  const videos = await fetchVideoInfos(cards.map(({ song }) => song.youtubeId));
  const { title, body } = additionsText(decks);
  const editions = decks.filter(({ isNew }) => isNew);
  const url = await openForkPullRequest({
    token,
    repository: DECK_REPOSITORY,
    branch: 'tunetrace-additions',
    title,
    titleOfSeveral: 'Add several song cards',
    body,
    files: [
      ...decks.map(({ file, isNew, cards: added }) => ({
        path: file,
        message: `${title} (${file})`,
        isNew,
        edit: (csv: string, base: string) => addToDeckCsv(csv, base, added, videos),
      })),
      ...(editions.length
        ? [
            {
              path: 'playlists.csv',
              message: `${title} (playlists.csv)`,
              edit: (csv: string) => addToCatalogue(csv, editions),
            },
          ]
        : []),
    ],
  });
  return { url, cards };
}
