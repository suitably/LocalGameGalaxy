import { describe, expect, it } from 'vitest';
import { cardRound, drawFromPlaylist, reveal } from './round';
import type { Deck, Song } from './types';

const song = (youtubeId: string): Song => ({ title: 'S', artist: 'A', youtubeId });
const deck = (...ids: string[]): Deck => ({
  id: 'p',
  cards: Object.fromEntries(ids.map((id, i) => [`0000${i}`, song(id)])),
});
const first = () => 0;
const last = (n: number) => n - 1;

describe('drawFromPlaylist', () => {
  it('plays every song once before it starts over', () => {
    const heard: string[] = [];
    let played: readonly string[] = [];
    for (let i = 0; i < 3; i++) {
      const round = drawFromPlaylist(deck('a', 'b', 'c'), played, first);
      if (round?.source !== 'playlist') throw new Error('no round');
      heard.push(round.song.youtubeId);
      played = round.played;
    }
    expect(heard).toEqual(['a', 'b', 'c']);
    // Starting over: not the song just heard, and the list of played songs is new.
    expect(drawFromPlaylist(deck('a', 'b', 'c'), played, last)).toMatchObject({
      song: { youtubeId: 'b' },
      played: ['b'],
      revealed: false,
    });
  });

  it('repeats the only song and has nothing to draw from an empty playlist', () => {
    expect(drawFromPlaylist(deck('a'), ['a'], first)).toMatchObject({ song: song('a') });
    expect(drawFromPlaylist(deck(), [], first)).toBeNull();
  });

  it('counts a song on two cards once', () => {
    expect(drawFromPlaylist(deck('a', 'a', 'b'), ['a'], first)).toMatchObject({ song: song('b') });
  });
});

it('reveals a card', () => {
  expect(reveal(cardRound(song('a')))).toEqual({ source: 'card', song: song('a'), revealed: true });
});
