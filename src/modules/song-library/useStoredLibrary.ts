import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../hooks/notifyContextCore';
import { createFavoritesSync } from './favoritesSync';
import { createPlaylistsSync, type PlaylistsSync } from './playlistsSync';
import type { LibraryPlaylist } from './songLibrary';
import type { SongLibraryStore } from './songLibraryStore';

/** Waits between attempts to load the lists while the server is away. */
const RETRY_MS = [5_000, 10_000, 20_000, 40_000, 60_000];

export interface StoredLibrary {
  /** True until the first attempt to load has ended. */
  isLoading: boolean;
  favorites: readonly string[];
  playlists: readonly LibraryPlaylist[];
  getPlaylists: PlaylistsSync['getPlaylists'];
  changePlaylists: PlaylistsSync['change'];
  /** Changes a playlist in the store; a toast says when that failed, and it gives undefined. */
  writePlaylist: <T>(action: () => Promise<T>) => Promise<T | undefined>;
  /** Changes one song in the store; a toast says when that failed. */
  toggleFavorite: (songId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * Favourites and playlists of a store, for Melodiq and Melodiq Notes (#636). Lists that could not
 * be loaded are loaded again later (#1294), playlists that changed meanwhile at once (#1317). Every
 * store starts empty, and without one it stays so; a new `revision` loads the lists again.
 */
export function useStoredLibrary(store: SongLibraryStore | null, revision = 0): StoredLibrary {
  const { t } = useTranslation();
  const notify = useNotify();
  // One each per store: lists of another server, and late answers from it, are not shown
  const { sync, lists } = useMemo(
    () => ({ sync: store && createFavoritesSync(store), lists: createPlaylistsSync() }),
    [store],
  );
  const favorites = useSyncExternalStore(
    sync?.subscribe ?? subscribeNever,
    sync?.getFavorites ?? getNone,
  );
  const playlists = useSyncExternalStore(lists.subscribe, lists.getPlaylists);
  const [isLoading, setIsLoading] = useState(true);
  const loader = useRef<{ load: () => Promise<void>; failed: boolean } | null>(null);

  useEffect(() => {
    if (!store || !sync) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const own = {
      failed: false,
      load: async () => {
        const applyFavorites = sync.beginLoad();
        const applyPlaylists = lists.beginLoad();
        try {
          const [ids, loaded] = await Promise.all([store.getFavorites(), store.listPlaylists()]);
          if (loader.current !== own) return;
          applyFavorites(ids);
          own.failed = false;
          failures = 0;
          clearTimeout(timer);
          if (!applyPlaylists(loaded)) {
            await lists.writesEnded();
            if (loader.current === own) await own.load();
            return;
          }
        } catch (e) {
          if (loader.current !== own) return;
          console.warn('[SongLibrary] Loading failed:', e);
          own.failed = true;
          clearTimeout(timer);
          timer = setTimeout(
            () => void own.load(),
            RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)],
          );
        }
        setIsLoading(false);
      },
    };
    const onOnline = () => {
      if (own.failed) void own.load();
    };
    loader.current = own;
    void own.load();
    window.addEventListener('online', onOnline);
    return () => {
      loader.current = null;
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
    };
  }, [store, sync, lists, revision]);

  const refresh = useCallback(async () => loader.current?.load(), []);

  const toggleFavorite = useCallback(
    async (songId: string) => {
      if (!sync) return;
      try {
        await sync.toggle(songId);
        // The server is back: load what is still missing
        if (loader.current?.failed) await refresh();
      } catch (e) {
        console.warn('[SongLibrary] Saving a favourite failed:', e);
        notify(t('melodiq.library.favorite_not_saved'), 'error');
        await refresh();
      }
    },
    [sync, refresh, notify, t],
  );

  const writePlaylist = useCallback<StoredLibrary['writePlaylist']>(
    async (action) => {
      try {
        return await lists.write(action);
      } catch (e) {
        console.warn('[SongLibrary] Saving failed:', e);
        notify(t('melodiq.library.playlist_not_saved'), 'error');
        await refresh();
        return undefined;
      }
    },
    [lists, refresh, notify, t],
  );

  return {
    isLoading,
    favorites,
    playlists,
    getPlaylists: lists.getPlaylists,
    changePlaylists: lists.change,
    writePlaylist,
    toggleFavorite,
    refresh,
  };
}

const NONE: readonly string[] = [];
const getNone = () => NONE;
const subscribeNever = () => () => {};
