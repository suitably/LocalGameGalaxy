import type { Deck, Round, Song } from './types';

/** A whole number from 0 up to, not including, `limit`. */
export type Pick = (limit: number) => number;

type PlaylistRound = Extract<Round, { source: 'playlist' }>;

/** The songs of a playlist, each once: the same song can be on two cards of a deck. */
export const songsOf = (deck: Deck): Song[] => [
  ...new Map(Object.values(deck.cards).map((song) => [song.youtubeId, song])).values(),
];

/**
 * Draws a song that was not played yet. When all were, the playlist starts over, without the song
 * just heard. Null for an empty playlist.
 */
export function drawFromPlaylist(
  deck: Deck,
  played: readonly string[],
  pick: Pick,
): PlaylistRound | null {
  const songs = songsOf(deck);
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

/** The round, or the turn on a timeline, goes on with the corrected song. */
export function replaceSong<
  T extends { song: Song; played?: readonly string[]; taken?: readonly string[] },
>(round: T, song: Song): T {
  const { played, taken } = round;
  const corrected = (ids: readonly string[]) =>
    ids.map((id) => (id === round.song.youtubeId ? song.youtubeId : id));
  return {
    ...round,
    song,
    ...(played && { played: corrected(played) }),
    ...(taken && { taken: corrected(taken) }),
  };
}

export const reveal = (round: Round): Round => ({ ...round, revealed: true });
