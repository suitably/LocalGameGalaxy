import { describe, expect, it } from 'vitest';
import { searchLibrary } from './librarySearch';
import type { SongMeta } from '../db';
import { ACCENT_QUERIES, ACCENT_SONGS } from '../../../lib/utils/searchText.fixture';

const songs = [{ id: '1', title: 'Dancing Queen', artist: 'ABBA' }] as SongMeta[];

describe('searchLibrary audit', () => {
  it('ignores surrounding whitespace of the query', () => {
    expect(searchLibrary(songs, 'abba ')).toHaveLength(1);
    expect(searchLibrary(songs, '  dancing')).toHaveLength(1);
  });
  it('matches words across title and artist', () => {
    expect(searchLibrary(songs, 'abba dancing')).toHaveLength(1);
  });
  it.each(ACCENT_QUERIES)('finds "%s" with or without its accents (#2437, #2483)', (query, id) => {
    expect(searchLibrary(ACCENT_SONGS as SongMeta[], query).map((s) => s.id)).toEqual([id]);
  });
  it('finds a song by any of its languages and genres (#2387)', () => {
    const mixed = [
      { id: '1', title: 'A', artist: 'X', genre: 'Rock, Pop', language: 'English, French' },
    ] as SongMeta[];
    expect(searchLibrary(mixed, '', { language: 'french' })).toHaveLength(1);
    expect(searchLibrary(mixed, '', { genre: 'Pop' })).toHaveLength(1);
    expect(searchLibrary(mixed, '', { language: 'German' })).toHaveLength(0);
  });
});
