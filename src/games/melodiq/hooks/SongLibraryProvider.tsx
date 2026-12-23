import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import db from '../db';
import { melodiqFetch } from '../api/melodiqFetch';
import { generateUUID } from '../../../lib/uuid';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { SongLibraryContext, type SongLibraryState } from './useSongLibrary';
import {
  changeSongIds,
  chooseLibraryStoreKind,
  createCompanionLibraryStore,
  createLocalLibraryStore,
  type LibraryPlaylist,
  type PlaylistPatch,
  type PlaylistSongChange,
  useStoredLibrary,
  type SongLibraryStore,
} from '../../../modules/song-library';
import { onCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
} from '../../../lib/companion/companionSettings';

/** Names the active companion server and its user; null without one. */
const companionConnection = () =>
  isHelperActive() && getHelperUrl() ? `${getHelperUrl()} ${getHelperToken()}` : null;

/** The store of the companion `connection`, or of this device without one. */
function createStore(connection: string | null): SongLibraryStore {
  if (connection !== null) return createCompanionLibraryStore(melodiqFetch);
  return createLocalLibraryStore({
    favorites: {
      get: () => storage.get(STORAGE_KEYS.MELODIQ_FAVORITES),
      set: (value) => storage.set(STORAGE_KEYS.MELODIQ_FAVORITES, value),
    },
    playlists: db.playlists,
    newId: generateUUID,
  });
}

/** Favourites and playlists (#636) from the companion (per API user) or this device. */
export const SongLibraryProvider: React.FC<{
  hasLocalFolder: boolean;
  /** A new value loads the stored lists again. */
  revision?: number;
  children: React.ReactNode;
}> = ({ hasLocalFolder, revision = 0, children }) => {
  const [companion, setCompanion] = useState(companionConnection);
  const storeKind = chooseLibraryStoreKind({
    hasLocalFolder,
    companionActive: companion !== null,
  });
  // Another server or user has other lists: a new connection gets a new store
  const connection = storeKind === 'companion' ? companion : null;
  const store = useMemo(() => createStore(connection), [connection]);
  const {
    isLoading,
    favorites,
    playlists,
    getPlaylists,
    changePlaylists: commit,
    toggleFavorite,
    refresh,
  } = useStoredLibrary(store, revision);

  useEffect(() => {
    const onSettings = () => setCompanion(companionConnection());
    return onCompanionSettingsChanged(onSettings);
  }, []);

  /** Runs a store write; on failure the stored state is reloaded. */
  const write = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await action();
      } catch (e) {
        console.warn('[SongLibrary] Saving failed:', e);
        await refresh();
        return undefined;
      }
    },
    [refresh],
  );

  /** The latest change of each playlist; only its answer has all the changes before it. */
  const latestChange = useRef(new Map<string, object>());

  /** Shows `next` at once, then what the store answers: another device may have changed more. */
  const update = useCallback(
    async (
      id: string,
      next: (p: LibraryPlaylist) => LibraryPlaylist,
      save: () => Promise<LibraryPlaylist | null>,
    ) => {
      if (!getPlaylists().find((p) => p.id === id)?.mine) return;
      const show = (change: typeof next) =>
        commit((all) => all.map((p) => (p.id === id ? change(p) : p)));
      const token = {};
      latestChange.current.set(id, token);
      show(next);
      const stored = await write(save);
      if (latestChange.current.get(id) !== token) return;
      latestChange.current.delete(id);
      if (stored) show(() => stored);
      else if (stored === null) await refresh();
    },
    [commit, getPlaylists, refresh, write],
  );

  const patchPlaylist = useCallback(
    (id: string, patch: PlaylistPatch) =>
      update(
        id,
        (p) => ({ ...p, ...patch }),
        () => store.updatePlaylist(id, patch),
      ),
    [store, update],
  );

  const changeSongs = useCallback(
    (id: string, change: PlaylistSongChange) =>
      update(
        id,
        (p) => ({ ...p, songs: [...changeSongIds(p.songs, change)] }),
        () => store.changePlaylistSongs(id, change),
      ),
    [store, update],
  );

  const value = useMemo<SongLibraryState>(
    () => ({
      storeKind,
      isLoading,
      favorites,
      playlists,
      isFavorite: (songId) => favorites.includes(songId),
      toggleFavorite,
      refresh,
      createPlaylist: async (name, songs = []) => {
        const created = await write(() => store.createPlaylist({ name, songs, shared: false }));
        if (created) commit((all) => [...all, created]);
        return created?.id ?? '';
      },
      renamePlaylist: (id, name) => patchPlaylist(id, { name }),
      setPlaylistShared: (id, shared) => patchPlaylist(id, { shared }),
      deletePlaylist: async (id) => {
        commit((all) => all.filter((p) => p.id !== id));
        await write(() => store.deletePlaylist(id));
      },
      addSongsToPlaylist: (id, songIds) => changeSongs(id, { type: 'add', songIds }),
      removeSongFromPlaylist: (id, songId) => changeSongs(id, { type: 'remove', songId }),
      moveSongInPlaylist: (id, songId, place) => changeSongs(id, { type: 'move', songId, place }),
    }),
    [
      storeKind,
      isLoading,
      favorites,
      playlists,
      toggleFavorite,
      refresh,
      store,
      patchPlaylist,
      changeSongs,
      write,
      commit,
    ],
  );

  return <SongLibraryContext.Provider value={value}>{children}</SongLibraryContext.Provider>;
};
