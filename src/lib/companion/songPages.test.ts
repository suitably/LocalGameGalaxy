import { describe, expect, it, vi } from 'vitest';
import { allSongPages, SONGS_PER_ANSWER } from './songPages';

const library = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `s${i}` }));
/** A server as `GET /api/songs` is: pages of `SONGS_PER_ANSWER`. */
const server = (songs: unknown[]) =>
  vi.fn(async (path: string) => {
    const page = Number(new URLSearchParams(path.split('?')[1]).get('page') ?? 1);
    return songs.slice((page - 1) * SONGS_PER_ANSWER, page * SONGS_PER_ANSWER);
  });
const PATH = '/api/songs?all=1';

describe('allSongPages (#2591)', () => {
  it('asks once for a list that fits into one answer', async () => {
    const ask = server(library(3));
    expect(await allSongPages(PATH, ask)).toHaveLength(3);
    expect(ask.mock.calls).toEqual([[PATH]]);
  });

  it('gets the songs beyond the first answers', async () => {
    const songs = library(2 * SONGS_PER_ANSWER + 1);
    const ask = server(songs);
    expect(await allSongPages(PATH, ask)).toEqual(songs);
    expect(ask.mock.calls).toEqual([[PATH], [`${PATH}&page=2`], [`${PATH}&page=3`]]);
  });

  it('ends at a list that is exactly full', async () => {
    const ask = server(library(SONGS_PER_ANSWER));
    expect(await allSongPages(PATH, ask)).toHaveLength(SONGS_PER_ANSWER);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it.each([SONGS_PER_ANSWER, SONGS_PER_ANSWER + 5])(
    'takes the %i songs of a host that knows no pages once',
    async (count) => {
      const ask = vi.fn(async () => library(count));
      expect(await allSongPages(PATH, ask)).toHaveLength(count);
    },
  );

  it('takes a song that moved to the next page once, and two songs of one page with one id', async () => {
    const first = library(SONGS_PER_ANSWER);
    first[1] = first[0];
    const pages = [first, [first[SONGS_PER_ANSWER - 1], { id: 'new' }]];
    const songs = await allSongPages(PATH, async () => pages.shift());
    expect(songs).toEqual([...first, { id: 'new' }]);
  });

  it('rejects an answer that is no list', async () => {
    await expect(allSongPages(PATH, async () => null)).rejects.toThrow('Unexpected song list');
  });
});
