import { describe, expect, it } from 'vitest';
import { groupByAlbum } from './songLibrary';

describe('song library audit', () => {
  it('groupByAlbum sorts by album, then artist (as documented; the albums list shows the album as title)', () => {
    const groups = groupByAlbum([
      { id: '1', title: 't', artist: 'Abba', album: 'Zeta' },
      { id: '2', title: 't', artist: 'Queen', album: 'Alpha' },
    ]);
    expect(groups.map((g) => g.artist)).toEqual(['Queen', 'Abba']);
  });
});
