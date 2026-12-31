import { libraryCollator, songTags } from '../../../modules/song-library';
import type { SongMeta } from '../db';
import type { DownloadJob } from '../hooks/useDownloads';

export type SortOption =
  'title-asc' | 'title-desc' | 'artist-asc' | 'artist-desc' | 'year-desc' | 'year-asc';

/** What the library can be filtered by, in the order the panel shows it. */
export const FACETS = ['genre', 'language', 'edition'] as const;

/** The chosen values of each facet; an empty list does not filter. */
export type ActiveFilters = Record<(typeof FACETS)[number], string[]>;

export const NO_FILTERS: ActiveFilters = { genre: [], language: [], edition: [] };

export const activeFilterCount = (filters: ActiveFilters): number =>
  FACETS.reduce((count, facet) => count + filters[facet].length, 0);

export interface FilterableSong {
  title?: string;
  artist?: string;
  year?: string | number;
  genre?: string;
  language?: string;
  edition?: string;
}

/** A song may have several genres and languages; an edition name may contain a comma (#2387). */
const facetValues = (song: FilterableSong, facet: (typeof FACETS)[number]): string[] => {
  if (facet !== 'edition') return songTags(song[facet]);
  return song.edition ? [song.edition] : [];
};

/** Keeps songs matching every non-empty facet selection. */
export function applyFacetFilters<T extends FilterableSong>(
  songs: T[],
  filters: ActiveFilters,
): T[] {
  return songs.filter((song) =>
    FACETS.every(
      (facet) =>
        filters[facet].length === 0 ||
        facetValues(song, facet).some((value) => filters[facet].includes(value)),
    ),
  );
}

/** The values the songs have for each facet, sorted. */
export function facetOptions(songs: FilterableSong[]): ActiveFilters {
  const values = (facet: (typeof FACETS)[number]) =>
    [...new Set(songs.flatMap((song) => facetValues(song, facet)))].sort(libraryCollator.compare);
  return { genre: values('genre'), language: values('language'), edition: values('edition') };
}

/** A sorted copy; songs without a year sort last for ascending and first for descending years. */
export function sortSongs<T extends FilterableSong>(songs: T[], sortOption: SortOption): T[] {
  const yearOf = (song: T, fallback: number) => parseInt(String(song.year || fallback)) || fallback;
  const sorted = [...songs];
  sorted.sort((a, b) => {
    switch (sortOption) {
      case 'title-asc':
        return (a.title || '').localeCompare(b.title || '');
      case 'title-desc':
        return (b.title || '').localeCompare(a.title || '');
      case 'artist-asc':
        return (a.artist || '').localeCompare(b.artist || '');
      case 'artist-desc':
        return (b.artist || '').localeCompare(a.artist || '');
      case 'year-desc':
        return yearOf(b, 0) - yearOf(a, 0);
      case 'year-asc':
        return yearOf(a, 9999) - yearOf(b, 9999);
      default:
        return 0;
    }
  });
  return sorted;
}

/**
 * Placeholder songs for running download jobs whose song is not in the library yet, so the
 * list shows them while they download.
 */
export function jobPlaceholderSongs(jobs: readonly DownloadJob[], library: SongMeta[]): SongMeta[] {
  const placeholders: SongMeta[] = jobs
    .filter((j) => (j.status === 'pending' || j.status === 'running') && j.title)
    .map((j) => ({
      id: `job-${j.jobId}`,
      title: j.title || 'Unknown',
      artist: j.artist || 'Unknown',
      isDownloading: true,
      jobId: j.jobId,
      usdbId: j.usdbId ? Number(j.usdbId) : undefined,
      hasCover: false,
      hasVideo: false,
      bpm: 0,
      year: '',
      language: '',
      genre: '',
      start: 0,
      end: 0,
      duration: 0,
      edition: '',
    }));
  return placeholders.filter(
    (d) =>
      !library.some(
        (s) =>
          s.title?.toLowerCase() === d.title.toLowerCase() &&
          s.artist?.toLowerCase() === d.artist.toLowerCase(),
      ),
  );
}
