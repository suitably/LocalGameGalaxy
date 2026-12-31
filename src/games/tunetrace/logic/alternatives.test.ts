import { expect, it } from 'vitest';
import { songVideos, videosInDecks, youtubeSearchUrl } from './alternatives';
import type { Song } from './types';

const song = (title: string, artist: string, youtubeId: string): Song => ({
  title,
  artist,
  youtubeId,
});

it('finds the same song in other decks, however it is written', () => {
  const wanted = song('Beyoncé! (Remastered 2009)', 'Jay-Z feat. Someone', 'own');
  const cards = {
    1: wanted,
    2: song('Beyonce - Radio Edit', 'JAY Z', 'other'),
    3: song('Beyoncé', 'Jay-Z & Friends', 'third'),
    4: song('Beyoncé', 'Somebody Else', 'cover'),
    5: song('Another', 'Jay-Z', 'another'),
  };
  const decks = [
    { id: 'a', cards },
    { id: 'b', cards },
  ];
  expect(videosInDecks(wanted, decks)).toEqual(['other', 'third']);
  // A title that is nothing but brackets still counts as a title.
  expect(
    videosInDecks(song('(A)', 'X', '1'), [{ id: 'a', cards: { 1: song('(B)', 'X', '2') } }]),
  ).toEqual([]);
});

it('takes search results of song length only', () => {
  const result = (id: string, duration: number) => ({ id, duration }) as never;
  expect(
    songVideos([
      result('abcdefghijk', 200),
      result('bcdefghijkl', 20),
      result('cdefghijklm', 4000),
      result('x', 200),
    ]),
  ).toEqual(['abcdefghijk']);
});

it('links to the search for the song', () => {
  expect(youtubeSearchUrl(song('A & B', 'C', 'x'))).toBe(
    'https://www.youtube.com/results?search_query=C+A+%26+B',
  );
});
