import { describe, expect, it } from 'vitest';
import { processServerSongs } from './serverSongsProvider';

const usdbIdOf = (raw: Record<string, unknown>) =>
  processServerSongs([{ id: '1', ...raw }], 'http://helper', '')[0].usdbId;

describe('processServerSongs usdbId (#1508)', () => {
  it('reads the number the server keeps in the song source', () => {
    expect(usdbIdOf({ source: { usdbId: '123', youtubeUrl: 'https://youtu.be/x' } })).toBe(123);
  });

  it('keeps the number of an entry a host passed on', () => {
    expect(usdbIdOf({ source: 'server', usdbId: 7 })).toBe(7);
  });

  it('is undefined for songs that do not come from USDB', () => {
    expect(usdbIdOf({})).toBeUndefined();
    expect(usdbIdOf({ source: { youtubeUrl: 'https://youtu.be/x' } })).toBeUndefined();
    expect(usdbIdOf({ source: null })).toBeUndefined();
  });
});
