import { describe, expect, it } from 'vitest';
import { mixDecks } from './deckMix';
import { countFresh, nextTurn, placeSong, startTimelineGame } from './timeline';
import type { Deck, Song, TimelineGame } from './types';

const song = (title: string, youtubeId: string, more: Partial<Song> = {}): Song => ({
  title,
  artist: 'Band',
  year: '1980',
  youtubeId,
  ...more,
});
const deck = (id: string, ...songs: Song[]): Deck => ({
  id,
  name: id,
  cards: Object.fromEntries(songs.map((s, i) => [String(i + 1).padStart(5, '0'), s])),
});
const mixed = (...decks: Deck[]) => Object.values(mixDecks(decks).cards);

describe('mixDecks', () => {
  it('has the songs of all playlists, although their cards have the same numbers', () => {
    const [a, b, c] = [song('A', 'a'), song('B', 'b'), song('C', 'c')];
    expect(mixed(deck('x', a, b), deck('y', c))).toEqual([a, b, c]);
  });

  it('has a song on several playlists once', () => {
    const songs = mixed(
      deck('x', song('Hit', 'a'), song('Tune', 'b')),
      // The same video under another title, and the same song with another video.
      deck('y', song('Hitt', 'a'), song('Tune - 2011 Remaster', 'c', { artist: 'Band feat. X' })),
    );
    expect(songs.map(({ youtubeId }) => youtubeId)).toEqual(['a', 'b']);
  });

  it('keeps songs of the same title by different artists apart', () => {
    expect(
      mixed(deck('x', song('Hit', 'a')), deck('y', song('Hit', 'b', { artist: 'B' }))),
    ).toHaveLength(2);
  });

  it('takes the version with a year, and the one the user corrected', () => {
    const undated = song('Hit', 'a', { year: undefined });
    const listed = song('Hit', 'b', { year: '1999' });
    const corrected = { ...listed, year: '1984', original: listed };
    expect(mixed(deck('x', undated), deck('y', listed))).toEqual([listed]);
    expect(mixed(deck('x', listed), deck('y', corrected))).toEqual([corrected]);
    expect(mixed(deck('x', corrected), deck('y', listed))).toEqual([corrected]);
  });

  it('is named the same in any order, and one playlist stays as it is', () => {
    const [x, y] = [deck('x', song('A', 'a')), deck('y')];
    expect(mixDecks([y, x]).id).toBe(mixDecks([x, y]).id);
    expect(mixDecks([x, y]).id).not.toBe(x.id);
    expect(mixDecks([x])).toBe(x);
  });

  it('has nothing without a playlist', () => {
    expect(mixed()).toEqual([]);
  });
});

it('plays every song of the playlists once, then the game is over', () => {
  const mix = mixDecks([
    deck('x', song('A', 'a'), song('B', 'b'), song('C', 'c')),
    deck('y', song('B', 'b'), song('C (Live)', 'z'), song('D', 'd')),
  ]);
  expect(countFresh(mix)).toBe(4);
  const first = () => 0;
  let game: TimelineGame | null = startTimelineGame(
    mix,
    [{ id: '1', name: 'One' }],
    { mode: 'together' },
    first,
  );
  while (game?.phase === 'placing') {
    const placed = placeSong(game, 0);
    if (placed.phase !== 'revealed') throw new Error(placed.phase);
    game = nextTurn(placed, mix, first);
  }
  expect(game?.played).toEqual(['a', 'b', 'c', 'd']);
});
