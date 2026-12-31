/**
 * Sends a corrected song as a pull request to the deck collection [ID: GAME-TUNETRACE-CORRECTION-PR]
 */
import { openForkPullRequest } from '../../../lib/githubForkPr';
import { correctDeckCsv, decksOfSong, listedSong, reportText } from './corrections';
import { DECK_REPOSITORY, fetchCatalogue } from './deckSource';
import type { Deck, Song } from './types';
import { fetchVideoInfo } from './videoInfo';

/** Returns the address of the pull request. */
export async function sendCorrection(
  song: Song,
  decks: readonly Deck[],
  token: string,
): Promise<string> {
  const ids = new Set(decksOfSong(song, decks).map(({ deck }) => deck.id));
  const before = listedSong(song);
  const [offers, video] = await Promise.all([
    fetchCatalogue(),
    song.youtubeId === before.youtubeId ? null : fetchVideoInfo(song.youtubeId),
  ]);
  const { title, body } = reportText(song, decks);
  return openForkPullRequest({
    token,
    repository: DECK_REPOSITORY,
    branch: 'tunetrace-corrections',
    title,
    titleOfSeveral: 'Correct several songs',
    body,
    files: offers
      .filter(({ id }) => ids.has(id))
      .map(({ file }) => ({
        path: file,
        message: `${title} (${file})`,
        edit: (csv, base) => correctDeckCsv(csv, base, song, video?.title ?? ''),
      })),
  });
}
