import { useDeferredValue, useMemo, useState } from 'react';
import { type SongMeta } from '../db';
import { type DownloadJob } from './useDownloads';
import {
  NO_FILTERS,
  activeFilterCount,
  applyFacetFilters,
  facetOptions,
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
  /** The library's list follows the search field, so that typing never waits for it (#2595). */
  const listQuery = useDeferredValue(searchQuery);
  const [isOnlineSearch, setIsOnlineSearch] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sortOption, setSortOption] = useState<SortOption>('title-asc');

  const [activeFilters, setActiveFilters] = useState<ActiveFilters>(NO_FILTERS);

  const online = useOnlineSearch(searchQuery, isOnlineSearch);
  const onlineSongs = online.onlineSearch.kind === 'done' ? online.onlineSearch.songs : NO_SONGS;

  const filteredSongs = useMemo(() => {
    let result = songs;

    if (jobs) result = [...jobPlaceholderSongs(jobs, result), ...result];

    // every word must match title, artist or album (#636)
    if (listQuery) result = filterLibrary(result, listQuery);

    return sortSongs(applyFacetFilters(result, activeFilters), sortOption);
  }, [songs, jobs, listQuery, activeFilters, sortOption]);

  // The filters hold values of the own library, which online songs often lack (#2362)
  const sortedOnlineSongs = useMemo(
    () => sortSongs(onlineSongs, sortOption),
    [onlineSongs, sortOption],
  );

  const filterOptions = useMemo(() => facetOptions(songs), [songs]);

  const clearFilters = () => setActiveFilters(NO_FILTERS);
  const showAllSongs = () => {
    setSearchQuery('');
    clearFilters();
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
    sortedOnlineSongs,
    filterOptions,
    filterCount: activeFilterCount(activeFilters),
    clearFilters,
    showAllSongs,
  };
}
