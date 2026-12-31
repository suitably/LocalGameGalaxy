import { describe, expect, it } from 'vitest';
import type { SongMeta } from '../db';
import type { DownloadJob } from '../hooks/useDownloads';
import {
  NO_FILTERS,
  activeFilterCount,
  applyFacetFilters,
  facetOptions,
  jobPlaceholderSongs,
  sortSongs,
} from './songFilters';

describe('applyFacetFilters', () => {
  const songs = [
    { title: 'A', genre: 'Pop', language: 'English' },
    { title: 'B', genre: 'Rock', language: 'English' },
    { title: 'C' },
  ];
  const titles = (filters: object) =>
    applyFacetFilters(songs, { ...NO_FILTERS, ...filters }).map((s) => s.title);
  it('keeps everything without selection', () => {
    expect(titles({})).toEqual(['A', 'B', 'C']);
  });
  it('keeps any chosen value of a facet, and only songs that match every facet', () => {
    expect(titles({ genre: ['Pop', 'Rock'] })).toEqual(['A', 'B']);
    expect(titles({ genre: ['Pop'], language: ['English'] })).toEqual(['A']);
    expect(titles({ genre: ['Pop'], language: ['German'] })).toEqual([]);
  });
  it('lists the values of the songs, each once and sorted', () => {
    expect(facetOptions([...songs].reverse())).toEqual({
      genre: ['Pop', 'Rock'],
      language: ['English'],
      edition: [],
    });
  });
  it('sorts the values as people do: capitals and umlauts beside their letter (#2444)', () => {
    const genres = ['Zouk', 'pop', 'Rock', 'Ärzte-Punk', 'Disco'];
    expect(facetOptions(genres.map((genre) => ({ genre }))).genre).toEqual([
      'Ärzte-Punk',
      'Disco',
      'pop',
      'Rock',
      'Zouk',
    ]);
  });
  describe('songs with several languages or genres (#2387)', () => {
    const mixed = [
      { title: 'A', genre: 'Pop', language: 'German' },
      { title: 'B', genre: 'Rock', language: 'English' },
      { title: 'C', genre: 'Rock, Pop', language: 'English, French', edition: 'Rock, Vol. 1' },
    ];
    const mixedTitles = (filters: object) =>
      applyFacetFilters(mixed, { ...NO_FILTERS, ...filters }).map((s) => s.title);
    it('offers each part once, the edition as a whole', () => {
      expect(facetOptions(mixed)).toEqual({
        genre: ['Pop', 'Rock'],
        language: ['English', 'French', 'German'],
        edition: ['Rock, Vol. 1'],
      });
    });
    it('finds a song by any of its parts', () => {
      expect(mixedTitles({ language: ['English'] })).toEqual(['B', 'C']);
      expect(mixedTitles({ language: ['French'] })).toEqual(['C']);
      expect(mixedTitles({ genre: ['Pop'] })).toEqual(['A', 'C']);
      expect(mixedTitles({ edition: ['Rock, Vol. 1'] })).toEqual(['C']);
      expect(mixedTitles({ edition: ['Rock'] })).toEqual([]);
    });
  });
  it('counts the chosen values', () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(activeFilterCount({ genre: ['Pop', 'Rock'], language: [], edition: ['X'] })).toBe(3);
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
