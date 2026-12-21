import { describe, expect, it } from 'vitest';
import {
  acquisitionOf,
  normalizeName,
  playlistId,
  playlistRecipe,
  scoreRecipe,
  songId,
  songRecipe,
  tabletopId,
  tabletopRecipe,
  type PlayedItem,
} from './playedTonight';
import {
  addPlayed,
  MAX_PLAYED_ITEMS,
  mergePlayed,
  missingFrom,
  parsePlayedItem,
  parsePlayedList,
  pickPlayed,
} from './playedTonightMerge';

const A = { addedAt: 1000, addedBy: 'host-a' };
const B = { addedAt: 2000, addedBy: 'host-b' };

describe('ids are the same on every host', () => {
  it('normalises case, spacing and Unicode forms', () => {
    expect(normalizeName('  Die  ÄRZTE ')).toBe('die ärzte');
    expect(songId('Die  Ärzte', 'Westerland')).toBe(songId('die a\u0308rzte', ' WESTERLAND '));
    expect(songId('AC|DC', 'T|N|T')).toBe('song:ac/dc|t/n/t');
    expect(songId('a', 'b c')).not.toBe(songId('a b', 'c'));
  });

  it('names a Workshop game by its Workshop id, an own game by author and name', () => {
    expect(tabletopId({ name: 'Catan', workshopId: '123' })).toBe('tabletop:workshop:123');
    expect(tabletopId({ name: 'My Game', author: 'Me' })).toBe('tabletop:own:me|my game');
    expect(tabletopId({ name: 'My Game' })).toBe('tabletop:own:|my game');
    expect(playlistId(' Party  Mix ')).toBe('playlist:party mix');
  });
});

describe('recipes name sources the server really has', () => {
  it('a karaoke song can be searched on USDB; a stream URL is kept, a local path is not', () => {
    const stream = songRecipe(
      {
        title: ' Song ',
        artist: 'Band',
        video: 'https://www.youtube.com/watch?v=abc',
        karaoke: true,
      },
      A,
    );
    expect(stream).toMatchObject({ type: 'song', title: 'Song', version: 0, ...A });
    expect(stream.sources).toEqual([
      { type: 'usdb-search', artist: 'Band', title: 'Song' },
      { type: 'video-url', url: 'https://www.youtube.com/watch?v=abc' },
    ]);
    const local = songRecipe({ title: 'Song', artist: 'Band', video: '/music/Song.mp4' }, A);
    expect(local.sources).toEqual([{ type: 'usdb-search', artist: 'Band', title: 'Song' }]);
    expect(acquisitionOf(stream)).toBe('source');
  });

  it('a song the server downloaded names its exact USDB id and YouTube address first', () => {
    const url = 'https://www.youtube.com/watch?v=abc';
    const recipe = songRecipe(
      { title: 'Song', artist: 'Band', video: url, source: { usdbId: '12345', youtubeUrl: url } },
      A,
    );
    expect(recipe.sources).toEqual([
      { type: 'usdb', usdbId: '12345' },
      { type: 'usdb-search', artist: 'Band', title: 'Song' },
      { type: 'video-url', url },
    ]);
    expect(parsePlayedItem(JSON.parse(JSON.stringify(recipe)))).toEqual(recipe);
    expect(
      parsePlayedItem({ ...recipe, sources: [{ type: 'usdb', usdbId: '1;drop' }] }),
    ).toMatchObject({
      sources: [],
    });
    const other = songRecipe(
      {
        title: 'S',
        artist: 'B',
        video: '/local.mp4',
        source: { youtubeUrl: 'https://y.example/1' },
      },
      A,
    );
    expect(other.sources.at(-1)).toEqual({ type: 'video-url', url: 'https://y.example/1' });
  });

  it('a song without karaoke text and stream URL can only be copied from the other host', () => {
    const notes = songRecipe({ title: 'Etude', artist: 'Me', karaoke: false, video: null }, A);
    expect(notes.sources).toEqual([]);
    expect(acquisitionOf(notes)).toBe('share');
  });

  it('a Workshop game is fetched from Steam again, an own game is own content', () => {
    const workshop = tabletopRecipe({ name: 'Catan', workshopId: '123', updatedAt: 5 }, A);
    expect(workshop.sources).toEqual([{ type: 'workshop', workshopId: '123' }]);
    expect(workshop.version).toBe(5);
    expect(acquisitionOf(workshop)).toBe('source');
    const own = tabletopRecipe({ name: ' Mine ', author: ' ' }, A);
    expect(own).toMatchObject({ name: 'Mine', author: null, sources: [], version: 0 });
    expect(acquisitionOf(own)).toBe('own');
  });

  it('playlists refer to songs by recipe id; scores are one item per round', () => {
    const list = playlistRecipe(
      'Party',
      [
        { artist: 'Band', title: 'Song' },
        { artist: 'BAND', title: 'song' },
        { artist: 'X', title: 'Y' },
      ],
      A,
    );
    expect(list.songIds).toEqual([songId('Band', 'Song'), songId('X', 'Y')]);
    expect(list.version).toBe(A.addedAt);
    const first = scoreRecipe('kniffel', { Ann: 210, Bob: 180 }, A);
    const second = scoreRecipe('kniffel', { Ann: 150, Bob: 190 }, B);
    expect(first.id).not.toBe(second.id);
    expect(acquisitionOf(list)).toBe('own');
    expect(acquisitionOf(first)).toBe('own');
  });
});

describe('mergePlayed: union by id', () => {
  const song = songRecipe({ title: 'Song', artist: 'Band' }, A);
  const sameSongLater = songRecipe({ title: 'SONG', artist: 'band' }, B);
  const other = songRecipe({ title: 'Other', artist: 'Band' }, B);
  const game = tabletopRecipe(
    { name: 'Mine', updatedAt: 10 },
    { addedAt: 1500, addedBy: 'host-a' },
  );
  const gameNewer = tabletopRecipe({ name: 'Mine', updatedAt: 20 }, B);
  const score = scoreRecipe('kniffel', { Ann: 1 }, B);

  it('keeps one entry per id and orders by first use', () => {
    const merged = mergePlayed([other, song], [sameSongLater, game]);
    expect(merged.map((i) => i.id)).toEqual([song.id, game.id, other.id]);
    // the earlier entry stays: the item was first used at A
    expect(merged[0]).toBe(song);
  });

  it('lets the higher version win, whatever the order', () => {
    expect(mergePlayed([game], [gameNewer])).toEqual([gameNewer]);
    expect(mergePlayed([gameNewer], [game])).toEqual([gameNewer]);
  });

  it('is commutative, associative and idempotent', () => {
    const x: PlayedItem[] = [song, game, score];
    const y: PlayedItem[] = [sameSongLater, gameNewer];
    const z: PlayedItem[] = [other, { ...song, addedBy: 'host-0' }];
    expect(mergePlayed(x, y)).toEqual(mergePlayed(y, x));
    expect(mergePlayed(mergePlayed(x, y), z)).toEqual(mergePlayed(x, mergePlayed(y, z)));
    expect(mergePlayed(x, x)).toEqual(mergePlayed(x));
    expect(mergePlayed(mergePlayed(x, y, z), y)).toEqual(mergePlayed(x, y, z));
    expect(mergePlayed()).toEqual([]);
  });

  it('breaks full ties the same way on both hosts', () => {
    const a = { ...song, title: 'Song' };
    const b = { ...song, title: 'song' };
    expect(pickPlayed(a, b)).toBe(pickPlayed(b, a));
    expect(pickPlayed({ ...song, addedBy: 'b' }, { ...song, addedBy: 'a' }).addedBy).toBe('a');
  });

  it('never removes an item and does not change its inputs', () => {
    const x = [song, game];
    const merged = addPlayed(x, other);
    expect(x).toHaveLength(2);
    expect(merged).toHaveLength(3);
    expect(addPlayed(merged, sameSongLater)).toEqual(merged);
  });

  it('missingFrom names what a peer lacks or holds in an older version', () => {
    expect(missingFrom([song, gameNewer, other], [sameSongLater, game])).toEqual([
      song,
      gameNewer,
      other,
    ]);
    expect(missingFrom([sameSongLater, game], [song, gameNewer])).toEqual([]);
    expect(missingFrom([song], [song])).toEqual([]);
  });
});

describe('lists from another device are rebuilt, not trusted', () => {
  const song = songRecipe({ title: 'Song', artist: 'Band', video: 'https://v.example/x' }, A);

  it('round-trips every item type through JSON', () => {
    const list = mergePlayed([
      song,
      tabletopRecipe({ name: 'Catan', workshopId: '123', updatedAt: 5 }, A),
      playlistRecipe('Party', [{ artist: 'Band', title: 'Song' }], B),
      scoreRecipe('kniffel', { Ann: 210 }, B),
    ]);
    expect(parsePlayedList(JSON.parse(JSON.stringify(list)))).toEqual(list);
  });

  it('drops malformed items and unknown fields', () => {
    const parsed = parsePlayedItem({
      ...song,
      extra: 'x',
      sources: [...song.sources, { type: 'file', path: '/etc' }, null],
    });
    expect(parsed).toEqual(song);
    for (const bad of [
      null,
      'text',
      { ...song, id: 'tabletop:x' },
      { ...song, id: '' },
      { ...song, type: 'video' },
      { ...song, addedAt: -1 },
      { ...song, addedAt: Number.NaN },
      { ...song, addedBy: '' },
      { ...song, title: 'x'.repeat(301) },
      { type: 'playlist', id: 'playlist:x', name: 'x', songIds: 'nope', ...A },
      { type: 'score', id: 'score:x', gameId: 'x', scores: [], ...A },
    ]) {
      expect(parsePlayedItem(bad)).toBeNull();
    }
  });

  it('keeps only http(s) video URLs and numeric Workshop ids', () => {
    const parsed = parsePlayedItem({
      ...song,
      sources: [
        { type: 'video-url', url: 'javascript:alert(1)' },
        { type: 'video-url', url: 'file:///etc/passwd' },
        { type: 'workshop', workshopId: '../1' },
        { type: 'workshop', workshopId: '42' },
        { type: 'usdb-search', artist: '', title: 'x' },
      ],
    });
    expect(parsed).toMatchObject({ sources: [{ type: 'workshop', workshopId: '42' }] });
  });

  it('cleans scores and song lists', () => {
    const score = parsePlayedItem({
      type: 'score',
      id: 'score:kniffel:1:a',
      gameId: 'kniffel',
      scores: { Ann: 5, Bob: 'many', '': 3, Cy: Number.POSITIVE_INFINITY },
      ...A,
    });
    expect(score).toMatchObject({ scores: { Ann: 5 }, version: 0 });
    const list = parsePlayedItem({
      type: 'playlist',
      id: 'playlist:p',
      name: 'P',
      songIds: ['song:a|b', 5, ''],
      version: 7,
      ...A,
    });
    expect(list).toMatchObject({ songIds: ['song:a|b'], version: 7 });
  });

  it('reads no more than the limit and nothing from a non-list', () => {
    const many = Array.from({ length: MAX_PLAYED_ITEMS + 50 }, (_, i) =>
      songRecipe({ title: `T${i}`, artist: 'A' }, { addedAt: i, addedBy: 'h' }),
    );
    expect(parsePlayedList(many)).toHaveLength(MAX_PLAYED_ITEMS);
    expect(parsePlayedList({ items: many })).toEqual([]);
    expect(parsePlayedList([song, song, null])).toEqual([song]);
  });
});
