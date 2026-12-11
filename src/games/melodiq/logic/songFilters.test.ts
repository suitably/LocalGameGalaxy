import { describe, expect, it } from 'vitest';
import type { SongMeta } from '../db';
import type { DownloadJob } from '../hooks/useDownloads';
import {
  applyFacetFilters,
  jobPlaceholderSongs,
  sortSongs,
  type ActiveFilters,
} from './songFilters';

const none: ActiveFilters = { year: [], genre: [], language: [], edition: [] };

describe('applyFacetFilters', () => {
  const songs = [
    { title: 'A', year: 1999, genre: 'Pop' },
    { title: 'B', year: '2005', genre: 'Rock' },
    { title: 'C' },
  ];
  it('keeps everything without selection', () => {
    expect(applyFacetFilters(songs, none)).toHaveLength(3);
  });
  it('matches year as string and requires a value when a facet is selected', () => {
    expect(applyFacetFilters(songs, { ...none, year: ['1999'] }).map((s) => s.title)).toEqual([
      'A',
    ]);
    expect(applyFacetFilters(songs, { ...none, genre: ['Pop', 'Rock'] })).toHaveLength(2);
  });
});

describe('sortSongs', () => {
  const songs = [
    { title: 'b', artist: 'z', year: 2000 },
    { title: 'a', artist: 'y' },
    { title: 'c', artist: 'x', year: 1990 },
  ];
  it('sorts by title and artist without mutating the input', () => {
    expect(sortSongs(songs, 'title-asc').map((s) => s.title)).toEqual(['a', 'b', 'c']);
    expect(sortSongs(songs, 'artist-asc').map((s) => s.artist)).toEqual(['x', 'y', 'z']);
    expect(sortSongs(songs, 'title-desc').map((s) => s.title)).toEqual(['c', 'b', 'a']);
    expect(songs[0].title).toBe('b');
  });
  it('puts songs without a year last when ascending, first when descending', () => {
    expect(sortSongs(songs, 'year-asc').map((s) => s.title)).toEqual(['c', 'b', 'a']);
    expect(sortSongs(songs, 'year-desc').map((s) => s.title)).toEqual(['b', 'c', 'a']);
  });
});

describe('jobPlaceholderSongs', () => {
  const job = (over: Partial<DownloadJob>): DownloadJob => ({
    jobId: 'j1',
    status: 'running',
    progress: 0,
    error: null,
    log: [],
    title: 'Title',
    artist: 'Artist',
    ...over,
  });
  it('creates placeholders for unfinished jobs with a title', () => {
    const result = jobPlaceholderSongs(
      [job({}), job({ jobId: 'j2', status: 'done' }), job({ jobId: 'j3', title: undefined })],
      [],
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'job-j1', isDownloading: true, jobId: 'j1' });
  });
  it('skips songs already in the library (case-insensitive)', () => {
    const lib = [{ id: 'x', title: 'title', artist: 'ARTIST' }] as SongMeta[];
    expect(jobPlaceholderSongs([job({})], lib)).toEqual([]);
  });
});
