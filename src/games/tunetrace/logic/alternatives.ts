/**
 * Other videos of a song whose own video cannot be played, e.g. because it is blocked in the
 * user's country [ID: GAME-TUNETRACE-ALTERNATIVES]
 */
import type { YouTubeResult } from '../../../lib/companion/songDownloadApi';
import type { Deck, Song } from './types';

const letters = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
/** Without "(Remastered)", "[Live]" or " - Radio Edit". */
const plainTitle = (title: string) =>
  letters(title.replace(/[([].*|\s[-–]\s.*/u, '')) || letters(title);
const firstArtist = (artist: string) =>
  letters(artist.split(/,|&|;|\s(?:feat|ft|featuring|with|x)\b/i)[0]);

/** The same for one song in several decks, however they word it and whatever video they have. */
export const songKey = ({ title, artist }: Song) => `${plainTitle(title)} ${firstArtist(artist)}`;

/** The videos other decks have for the same song. */
export function videosInDecks(song: Song, decks: readonly Deck[]): string[] {
  const videos = decks
    .flatMap((deck) => Object.values(deck.cards))
    .filter((other) => other.youtubeId !== song.youtubeId && songKey(other) === songKey(song))
    .map((other) => other.youtubeId);
  return [...new Set(videos)];
}

export const searchText = ({ artist, title }: Song) => `${artist} ${title}`.trim();

/** YouTube's own search page for the song. */
export const youtubeSearchUrl = (song: Song) =>
  `https://www.youtube.com/results?${new URLSearchParams({ search_query: searchText(song) })}`;

/** Search results that can be the song: no clips, no albums or mixes. */
export const songVideos = (results: readonly YouTubeResult[]): string[] =>
  results
    .filter(({ id, duration }) => /^[\w-]{11}$/.test(id) && duration >= 60 && duration <= 720)
    .map(({ id }) => id);
