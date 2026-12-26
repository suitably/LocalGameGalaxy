import { describe, expect, it } from 'vitest';
import { searchLibrary } from './librarySearch';
import type { SongMeta } from '../db';

const songs = [{ id: '1', title: 'Dancing Queen', artist: 'ABBA' }] as SongMeta[];

describe('searchLibrary audit', () => {
  it('ignores surrounding whitespace of the query', () => {
    expect(searchLibrary(songs, 'abba ')).toHaveLength(1);
    expect(searchLibrary(songs, '  dancing')).toHaveLength(1);
  });
  it('matches words across title and artist', () => {
    expect(searchLibrary(songs, 'abba dancing')).toHaveLength(1);
  });
});
