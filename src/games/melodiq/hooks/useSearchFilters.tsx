import { useState, useMemo } from 'react';
import { type SongMeta } from '../db';
import { type DownloadJob } from './useDownloads';
import {
  applyFacetFilters,
  jobPlaceholderSongs,
  sortSongs,
  type ActiveFilters,
  type SortOption,
} from '../logic/songFilters';
import { type UsdbSongItem } from '../types';
import { filterLibrary } from '../../../modules/song-library';
import { useOnlineSearch } from './useOnlineSearch';

export type { SortOption, ActiveFilters } from '../logic/songFilters';

const NO_SONGS: UsdbSongItem[] = [];

export function useSearchFilters(songs: SongMeta[], jobs?: DownloadJob[]) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isOnlineSearch, setIsOnlineSearch] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sortOption, setSortOption] = useState<SortOption>('title-asc');

  const [activeFilters, setActiveFilters] = useState<ActiveFilters>({
    year: [],
    genre: [],
    language: [],
    edition: [],
  });

  const online = useOnlineSearch(searchQuery, isOnlineSearch);
  const onlineSongs = online.onlineSearch.kind === 'done' ? online.onlineSearch.songs : NO_SONGS;

  const filteredSongs = useMemo(() => {
    let result = songs;

    if (jobs) result = [...jobPlaceholderSongs(jobs, result), ...result];

    // every word must match title, artist or album (#636)
    if (searchQuery) result = filterLibrary(result, searchQuery);

    return sortSongs(applyFacetFilters(result, activeFilters), sortOption);
  }, [songs, jobs, searchQuery, activeFilters, sortOption]);

  const filteredOnlineSongs = useMemo(() => {
    return sortSongs(applyFacetFilters(onlineSongs, activeFilters), sortOption);
  }, [onlineSongs, activeFilters, sortOption]);

  const availableYears = useMemo(
    () =>
      Array.from(new Set(songs.map((s) => s.year).filter(Boolean)))
        .sort()
        .reverse() as string[],
    [songs],
  );

  const availableGenres = useMemo(
    () => Array.from(new Set(songs.map((s) => s.genre).filter(Boolean))).sort() as string[],
    [songs],
  );

  const availableLanguages = useMemo(
    () => Array.from(new Set(songs.map((s) => s.language).filter(Boolean))).sort() as string[],
    [songs],
  );

  const availableEditions = useMemo(
    () => Array.from(new Set(songs.map((s) => s.edition).filter(Boolean))).sort() as string[],
    [songs],
  );

  const clearFilters = () => {
    setActiveFilters({ year: [], genre: [], language: [], edition: [] });
  };

  return {
    searchQuery,
    setSearchQuery,
    isOnlineSearch,
    setIsOnlineSearch,
    ...online,
    showFilters,
    setShowFilters,
    sortOption,
    setSortOption,
    activeFilters,
    setActiveFilters,
    filteredSongs,
    filteredOnlineSongs,
    availableYears,
    availableGenres,
    availableLanguages,
    availableEditions,
    clearFilters,
  };
}
