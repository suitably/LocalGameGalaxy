import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { type Song, type SongMeta } from '../db';
import { useSongFiles } from './useSongFiles';
import { isDeviceSongHost } from '../../../lib/deviceSongs';
import { SongLibraryProvider } from './SongLibraryProvider';
import { mergeLibraries, toLocalSongMeta } from '../logic/localSongMeta';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import {
  onPhoneHostConnected,
  PhoneHostDisconnectedError,
} from '../../../lib/companion/phoneHostLink';
import {
  getHelperConfig,
  processServerSongs,
  loadCachedServerSongs,
  saveServerSongsToCache,
  fetchServerSongs,
  fetchServerSongDetails,
} from '../logic/serverSongsProvider';
import { SongsContext, type LoadingProgress, type UseSongsResult } from './useSongsCore';
import {
  concernsServerConnection,
  onCompanionSettingsChanged,
  type CompanionSettingsChange,
} from '../../../lib/companion/companionSettingsEvents';
import { isSongMetaEntry, readList, storeListIfChanged } from '../logic/persistedState';
import { migrateStoredSongIds } from '../logic/songIdMigration';
import { withoutRemoteSongs } from '../logic/remoteLibrary';
import { useRemoteLibrary } from './useRemoteLibrary';

const isPhoneClient = () => new URLSearchParams(window.location.search).get('role') === 'client';
/** A phone lists its host's songs: kept apart, so it never passes them off as its own (#1241). */
const metaCacheKey = (isClient: boolean) =>
  isClient ? STORAGE_KEYS.MELODIQ_PHONE_META_CACHE : STORAGE_KEYS.MELODIQ_META_CACHE;
const readMetaCache = () => readList(metaCacheKey(isPhoneClient()), isSongMetaEntry) ?? [];
/** A phone always asks its host; the host needs the helper enabled, unless the app has the songs. */
const usesServerLibrary = () =>
  isPhoneClient() || (getHelperConfig().enabled && !isDeviceSongHost());

/**
 * Provider component managing both server-based and local song libraries.
 */
export const SongsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const files = useSongFiles(!isPhoneClient());
  const { localLibrary, songs: fileSongs, refresh: refreshFiles } = files;

  // The stored list can be megabytes of JSON: parsed once per mount (#1448)
  const [cachedSongs] = useState(readMetaCache);
  const [serverSongs, setServerSongs] = useState<SongMeta[]>(cachedSongs);
  // Mount state is computed here, so the mount effect only fetches (#846).
  const [isServerLoading, setIsServerLoading] = useState(
    () => usesServerLibrary() && cachedSongs.length === 0,
  );
  const [hasConnectionError, setHasConnectionError] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress | null>(() =>
    usesServerLibrary() && cachedSongs.length === 0 ? { loaded: 0, total: 0 } : null,
  );

  /** Counts up when stored favourites or playlists got new song ids (#1290), to load them again. */
  const [libraryRevision, setLibraryRevision] = useState(0);

  const serverContentCache = useRef(new Map<string, string>());
  /** Songs listed now, stored or loaded (state is not readable in the async loader). */
  const serverSongCount = useRef(cachedSongs.length);
  /** Number of the newest load; results and errors of an older one are dropped (#1301). */
  const latestLoad = useRef(0);

  /**
   * Fetches the server library; sets state only after awaiting (cache first, then fresh). Resolves
   * with the songs the server just answered (also when a newer load takes over), else undefined.
   */
  const fetchServerLibrary = useCallback(
    (forceRefresh: boolean): Promise<SongMeta[] | undefined> => {
      const load = ++latestLoad.current;
      const isOutdated = () => load !== latestLoad.current;
      // Read now: the page may have changed its role by the time the answer arrives
      const isClient = isPhoneClient();
      const cacheKey = metaCacheKey(isClient);
      const { url, token } = getHelperConfig();

      const toSongs = (rawData: Record<string, unknown>[]) => {
        const metas = processServerSongs(rawData, url, token, serverContentCache.current);
        return Array.from(new Map(metas.map((item) => [item.id, item])).values());
      };

      const applyServerData = (unique: SongMeta[]) => {
        serverSongCount.current = unique.length;
        setServerSongs(unique);
        storeListIfChanged(
          cacheKey,
          withoutRemoteSongs(unique).map((s) => ({ ...s, txtContent: undefined })),
        );
        setLoadingProgress({ loaded: unique.length, total: unique.length });
        setIsServerLoading(false);
      };

      // Caching doesn't make sense for Phone clients since the Host serves it
      const cached =
        !forceRefresh && !isClient ? loadCachedServerSongs(url) : Promise.resolve(null);
      // fetchServerSongs uses melodiqFetch: the local helper on the host, WebRTC to the host on a phone.
      return cached.then(async (cachedData) => {
        if (isOutdated()) return undefined;
        const loadedFromCache = Boolean(cachedData && cachedData.length > 0);
        if (cachedData && loadedFromCache) applyServerData(toSongs(cachedData));
        try {
          const freshData = await fetchServerSongs();
          const freshSongs = toSongs(freshData);
          if (isOutdated()) return freshSongs;
          setHasConnectionError(false);
          if (!isClient) {
            await saveServerSongsToCache(url, freshData);
          }
          const migrated = await migrateStoredSongIds(freshData).catch((e: unknown) => {
            console.warn('[SongsProvider] Stored song ids not updated:', e);
            return false;
          });
          if (migrated) setLibraryRevision((n) => n + 1);
          if (!isOutdated()) applyServerData(freshSongs);
          return freshSongs;
        } catch (e) {
          if (isOutdated()) return undefined;
          console.warn('[SongsProvider] Helper/WebRTC connection failed:', e);
          if (!loadedFromCache) {
            setIsServerLoading(false);
            setHasConnectionError(true);
            setLoadingProgress(null);
            // The list (also the stored one) stays through a short drop: the reconnect loads it again
            if (e instanceof PhoneHostDisconnectedError) return undefined;
            serverSongCount.current = 0;
            setServerSongs([]);
          }
          return undefined;
        }
      });
    },
    [],
  );

  /** Reload from an event: shows "loading" when nothing is listed yet or on a forced refresh. */
  const loadServerSongs = useCallback(
    async (forceRefresh = false) => {
      // Phone client always fetches from Host via WebRTC, Host needs helper enabled
      if (!usesServerLibrary()) {
        latestLoad.current++;
        setIsServerLoading(false);
        // the app took over from a server that did not answer
        if (isDeviceSongHost()) setHasConnectionError(false);
        return undefined;
      }
      if (forceRefresh || serverSongCount.current === 0) {
        setIsServerLoading(true);
        setLoadingProgress({ loaded: 0, total: 0 });
      }
      return fetchServerLibrary(forceRefresh);
    },
    [fetchServerLibrary],
  );

  useEffect(() => {
    storage.remove(STORAGE_KEYS.MELODIQ_META_CACHE_LEGACY);
    if (usesServerLibrary()) void fetchServerLibrary(false);

    const handleSettingsUpdate = (detail: CompanionSettingsChange | undefined) => {
      if (concernsServerConnection(detail)) loadServerSongs();
    };

    const handleRtcConnected = () => {
      loadServerSongs(true);
    };

    const unsubscribeSettings = onCompanionSettingsChanged(handleSettingsUpdate);
    const unsubscribeRtc = onPhoneHostConnected(handleRtcConnected);
    return () => {
      unsubscribeSettings();
      unsubscribeRtc();
    };
  }, [fetchServerLibrary, loadServerSongs]);

  // a forced read skips the stored list, which has no songs of other devices
  const reloadQuietly = useCallback(() => void fetchServerLibrary(true), [fetchServerLibrary]);
  useRemoteLibrary(usesServerLibrary() && !isPhoneClient(), reloadQuietly);

  // Merge local and server songs into unified library
  const songs = useMemo<SongMeta[]>(() => {
    return mergeLibraries(fileSongs.map(toLocalSongMeta), serverSongs);
  }, [fileSongs, serverSongs]);

  const refreshSongs = useCallback(async () => {
    const [serverList, deviceList] = await Promise.all([loadServerSongs(true), refreshFiles()]);
    // the list downloads end up in
    return usesServerLibrary() ? serverList : deviceList?.map(toLocalSongMeta);
  }, [loadServerSongs, refreshFiles]);

  const getSongById = useCallback(
    async (id: string): Promise<Song | undefined> => {
      // 1. Check local songs first
      const localFound = fileSongs.find((s) => s.id === id);
      if (localFound) {
        return localFound;
      }

      // 2. Check cached server content
      const serverFound = serverSongs.find((s) => s.id === id);
      const cachedTxt = serverContentCache.current.get(id);
      if (serverFound && cachedTxt) {
        return { ...serverFound, txtContent: cachedTxt } as Song;
      }

      // 3. Fetch from server API
      return fetchServerSongDetails(id);
    },
    [fileSongs, serverSongs],
  );

  const isLoading = isServerLoading || files.isLoading;

  const value = useMemo<UseSongsResult>(
    () => ({
      songs,
      isLoading,
      hasConnectionError,
      loadingProgress,
      refreshSongs,
      getSongById,
      localLibrary,
    }),
    [
      songs,
      isLoading,
      hasConnectionError,
      loadingProgress,
      refreshSongs,
      getSongById,
      localLibrary,
    ],
  );

  return (
    <SongsContext.Provider value={value}>
      <SongLibraryProvider hasLocalFolder={localLibrary.hasFolder} revision={libraryRevision}>
        {children}
      </SongLibraryProvider>
    </SongsContext.Provider>
  );
};
