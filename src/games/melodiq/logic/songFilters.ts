import type { SongMeta } from '../db';
import type { DownloadJob } from '../hooks/useDownloads';

export type SortOption =
  'title-asc' | 'title-desc' | 'artist-asc' | 'artist-desc' | 'year-desc' | 'year-asc';

export interface ActiveFilters {
  year: string[];
  genre: string[];
  language: string[];
  edition: string[];
}

export interface FilterableSong {
  title?: string;
  artist?: string;
  year?: string | number;
  genre?: string;
  language?: string;
  edition?: string;
}

/** Keeps songs matching every non-empty facet selection. */
export function applyFacetFilters<T extends FilterableSong>(
  songs: T[],
  filters: ActiveFilters,
): T[] {
  const matches = (selected: string[], value: string | undefined) =>
    selected.length === 0 || (!!value && selected.includes(value));
  return songs.filter(
    (song) =>
      matches(filters.year, song.year ? String(song.year) : undefined) &&
      matches(filters.genre, song.genre) &&
      matches(filters.language, song.language) &&
      matches(filters.edition, song.edition),
  );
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
