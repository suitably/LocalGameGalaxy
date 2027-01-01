/**
 * Sends changes of the user as one pull request to the deck collection
 * [ID: GAME-TUNETRACE-COLLECTION-PR]
 */
import { NothingToChangeError, openForkPullRequest } from '../../../lib/githubForkPr';
import { addToCatalogue, deckFileName } from './additions';
import { changeDeckCsv, changesIn, type FileChanges } from './changeCsv';
import { allChanges } from './changes';
import { decksOfSong, songOfCorrection } from './corrections';
import { DECK_REPOSITORY, fetchCatalogue } from './deckSource';
import type { ReportText } from './issueUrls';
import type { Correction, Deck, DeckAdditions, DeckChanges } from './types';
import { fetchVideoInfos } from './videoInfo';

/** Cards added to or taken out of one deck. */
type DeckCards = DeckAdditions & Partial<Pick<DeckChanges, 'removals'>>;

interface Submission {
  /** Songs, corrected in every deck of `decks` that has them. */
  corrections?: readonly Correction[];
  decks?: readonly Deck[];
  cards?: readonly DeckCards[];
  /** What the pull request says; `cards` are those the collection can take. */
  textOf: (cards: DeckCards[]) => ReportText;
  token: string;
}

interface Submitted {
  /** Address of the pull request. */
  url: string;
  /** It was open and had all of this before; nothing was sent. */
  isOld: boolean;
  /** What it has. The rest is about something the collection has changed itself since. */
  changes: FileChanges;
}

export async function sendToCollection(submission: Submission): Promise<Submitted> {
  const { corrections = [], decks = [], cards = [], textOf, token } = submission;
  const offers = await fetchCatalogue();
  const changed = cards.flatMap((entry) => {
    const offer = offers.find(({ id }) => id === entry.deck);
    const { region, deck } = entry;
    const file = offer?.file ?? (region && deckFileName(region, deck));
    return file ? [{ ...entry, isNew: !offer, file }] : [];
  });
  const correctedDecks = new Set(
    corrections.flatMap((correction) =>
      decksOfSong(songOfCorrection(correction), decks).map(({ deck }) => deck.id),
    ),
  );
  const corrected = offers.filter(({ id }) => correctedDecks.has(id));
  const files = new Map<string, FileChanges & { isNew: boolean }>();
  for (const { file } of corrected)
    files.set(file, { corrections: [...corrections], cards: [], removals: [], isNew: false });
  for (const { file, isNew, cards: added, removals = [] } of changed) {
    const inFile = files.get(file)?.corrections ?? [];
    files.set(file, { corrections: inFile, cards: added, removals, isNew });
  }
  if (!files.size) throw new NothingToChangeError('No deck the collection can take');

  const videos = await fetchVideoInfos([
    ...changed.flatMap((entry) => entry.cards.map(({ song }) => song.youtubeId)),
    ...corrections
      .filter(({ song, listed }) => song.youtubeId !== listed.youtubeId)
      .map(({ song }) => song.youtubeId),
  ]);
  const { title, body } = textOf(changed);
  const editions = changed.filter(({ isNew }) => isNew);
  /** By file, as it was edited last: an outdated pull request is read twice. */
  const done = new Map<string, FileChanges>();
  const pull = openForkPullRequest({
    token,
    repository: DECK_REPOSITORY,
    // One for everything, so that the same card cannot be in two open pull requests.
    branch: 'tunetrace-changes',
    formerBranches: ['tunetrace-additions', 'tunetrace-corrections'],
    title,
    titleOfSeveral: 'Change several songs and cards',
    body,
    files: [
      ...[...files].map(([path, { isNew, ...changes }]) => ({
        path,
        message: `${title} (${path})`,
        isNew,
        edit: (csv: string, base: string) => {
          const after = changeDeckCsv(csv, base, changes, videos);
          done.set(path, changesIn(after, base, changes));
          return after;
        },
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
  let isOld = false;
  const url = await pull.catch((error: unknown) => {
    const open = error instanceof NothingToChangeError && error.pull;
    const isThere = [...done.values()].some((changes) => allChanges(changes).length > 0);
    if (!open || !isThere) throw error;
    isOld = true;
    return open;
  });
  const all = [...done.values()];
  const doneCorrections = new Set(all.flatMap((changes) => changes.corrections));
  return {
    url,
    isOld,
    changes: {
      corrections: corrections.filter((correction) => doneCorrections.has(correction)),
      cards: all.flatMap((changes) => changes.cards),
      removals: all.flatMap((changes) => changes.removals),
    },
  };
}
