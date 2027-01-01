/**
 * Several playlists as one to draw from [ID: GAME-TUNETRACE-DECK-MIX]
 */
import { songKey } from './alternatives';
import type { Deck, Song } from './types';

/** A song with a year can stand on a timeline; then the user's own correction counts. */
const rank = (song: Song): number =>
  (song.year === undefined ? 0 : 2) + (song.original === undefined ? 0 : 1);

/** One song per key: the best ranked, else the first. */
function onePer(songs: readonly Song[], keyOf: (song: Song) => string): Song[] {
  const best = new Map<string, Song>();
  for (const song of songs) {
    const known = best.get(keyOf(song));
    if (!known || rank(song) > rank(known)) best.set(keyOf(song), song);
  }
  return [...best.values()];
}

/**
 * All songs of the playlists, each once, also when two lists have another video for it or word its
 * title differently. The id is the same for the same playlists in any order; the cards go by their
 * video, because card numbers repeat between decks. One playlist stays as it is.
 */
export function mixDecks(decks: readonly Deck[]): Deck {
  if (decks.length === 1) return decks[0];
  const songs = decks.flatMap(({ cards }) => Object.values(cards));
  const once = onePer(onePer(songs, songKey), ({ youtubeId }) => youtubeId);
  return {
    id: decks
      .map(({ id }) => id)
      .sort()
      .join('+'),
    cards: Object.fromEntries(once.map((song) => [song.youtubeId, song])),
  };
}
