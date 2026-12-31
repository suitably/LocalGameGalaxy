import type { Deck, Round, Song } from './types';

/** A whole number from 0 up to, not including, `limit`. */
export type Pick = (limit: number) => number;

/**
 * Draws a song that was not played yet. When all were, the playlist starts over, without the song
 * just heard. Null for an empty playlist.
 */
export function drawFromPlaylist(deck: Deck, played: readonly string[], pick: Pick): Round | null {
  // The same song can be on two cards of a deck.
  const songs = [...new Map(Object.values(deck.cards).map((s) => [s.youtubeId, s])).values()];
  if (!songs.length) return null;
  const heard = new Set(played);
  const fresh = songs.filter((song) => !heard.has(song.youtubeId));
  const startOver = fresh.length === 0;
  const others = songs.filter((song) => song.youtubeId !== played.at(-1));
  const choice = startOver ? (others.length ? others : songs) : fresh;
  const song = choice[pick(choice.length)];
  return {
    source: 'playlist',
    deck,
    song,
    played: startOver ? [song.youtubeId] : [...played, song.youtubeId],
    revealed: false,
  };
}

export const cardRound = (song: Song): Round => ({ source: 'card', song, revealed: false });

/** The round goes on with the corrected song. */
export const replaceSong = (round: Round, song: Song): Round =>
  round.source === 'card'
    ? { ...round, song }
    : {
        ...round,
        song,
        played: round.played.map((id) => (id === round.song.youtubeId ? song.youtubeId : id)),
      };

export const reveal = (round: Round): Round => ({ ...round, revealed: true });
