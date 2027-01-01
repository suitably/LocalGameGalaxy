/**
 * Sends a corrected song as a pull request to the deck collection [ID: GAME-TUNETRACE-CORRECTION-PR]
 */
import { sendToCollection } from './collectionPr';
import { correctionOf, listedSong, reportText } from './corrections';
import type { Deck, Song } from './types';

/** Returns the address of the pull request. */
export async function sendCorrection(
  song: Song,
  decks: readonly Deck[],
  token: string,
): Promise<string> {
  const { url } = await sendToCollection({
    corrections: [correctionOf(listedSong(song), song)],
    decks,
    textOf: () => reportText(song, decks),
    token,
  });
  return url;
}
