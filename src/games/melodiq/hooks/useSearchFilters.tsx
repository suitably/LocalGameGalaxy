import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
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
import { melodiqFetch } from '../api/melodiqFetch';
import { isUsdbLoginRequiredError, navigateToUsdbSettings } from '../utils/usdbNavigation';
import { filterLibrary } from '../../../modules/song-library';

export type { SortOption, ActiveFilters } from '../logic/songFilters';

export function useSearchFilters(songs: SongMeta[], jobs?: DownloadJob[]) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');
  const [isOnlineSearch, setIsOnlineSearch] = useState(false);
  const [onlineSongs, setOnlineSongs] = useState<UsdbSongItem[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sortOption, setSortOption] = useState<SortOption>('title-asc');

  const [activeFilters, setActiveFilters] = useState<ActiveFilters>({
    year: [],
    genre: [],
    language: [],
    edition: [],
  });

  // Online results only exist while an online search is active: dropped during render (#846)
  const onlineSearchActive = isOnlineSearch && !!searchQuery;
  if (!onlineSearchActive && onlineSongs.length > 0) {
    setOnlineSongs([]);
  }

  // Handle online search
  useEffect(() => {
    if (!isOnlineSearch || !searchQuery) return;

    const delayDebounceFn = setTimeout(async () => {
      setIsSearchingOnline(true);
      try {
        const data = await melodiqFetch(`/api/usdb/search?q=${encodeURIComponent(searchQuery)}`);
        if (data.songs) {
          setOnlineSongs(data.songs);
        } else if (Array.isArray(data)) {
          setOnlineSongs(data);
        } else {
          setOnlineSongs([]);
        }
      } catch (err: unknown) {
        console.error(err);
        if (isUsdbLoginRequiredError(err)) {
          navigateToUsdbSettings(navigate, location);
        }
      } finally {
        setIsSearchingOnline(false);
      }
    }, 800);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery, isOnlineSearch, navigate, location]);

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
    onlineSongs,
    isSearchingOnline,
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
