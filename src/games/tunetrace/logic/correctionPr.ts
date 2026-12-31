/**
 * Sends a corrected song as a pull request to the deck collection [ID: GAME-TUNETRACE-CORRECTION-PR]
 */
import { openForkPullRequest } from '../../../lib/githubForkPr';
import { correctDeckCsv, decksOfSong, listedSong, reportText, youtubeUrl } from './corrections';
import { DECK_REPOSITORY, fetchCatalogue } from './deckSource';
import type { Deck, Song } from './types';

/** The collection keeps the title of each video too. Empty when YouTube does not tell it. */
async function fetchVideoTitle(youtubeId: string): Promise<string> {
  const query = new URLSearchParams({ format: 'json', url: youtubeUrl(youtubeId) });
  try {
    const response = await fetch(`https://www.youtube.com/oembed?${query}`, {
      signal: AbortSignal.timeout(10_000),
      credentials: 'omit',
    });
    const { title } = (await response.json()) as { title?: unknown };
    return response.ok && typeof title === 'string' ? title : '';
  } catch {
    return '';
  }
}

/** Returns the address of the pull request. */
export async function sendCorrection(
  song: Song,
  decks: readonly Deck[],
  token: string,
): Promise<string> {
  const ids = new Set(decksOfSong(song, decks).map(({ deck }) => deck.id));
  const before = listedSong(song);
  const [offers, videoTitle] = await Promise.all([
    fetchCatalogue(),
    song.youtubeId === before.youtubeId ? '' : fetchVideoTitle(song.youtubeId),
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
        edit: (csv, base) => correctDeckCsv(csv, base, song, videoTitle),
      })),
  });
}
