import React, { useCallback, useEffect, useMemo, useState } from 'react';
import db from '../db';
import { melodiqFetch } from '../api/melodiqFetch';
import { generateUUID } from '../../../lib/uuid';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { addSongIds, moveSongId, type LibraryPlaylist } from '../../../modules/song-library';
import { SongLibraryContext, type SongLibraryState } from './useSongLibrary';
import {
  chooseLibraryStoreKind,
  createCompanionLibraryStore,
  createLocalLibraryStore,
  type PlaylistInput,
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

  const update = useCallback(
    async (id: string, patch: (p: LibraryPlaylist) => Partial<PlaylistInput>) => {
      const current = getPlaylists().find((p) => p.id === id);
      if (!current?.mine) return;
      const next = { ...current, ...patch(current) };
      commit((all) => all.map((p) => (p.id === id ? next : p)));
      await write(() => store.updatePlaylist(id, patch(current)));
    },
    [commit, getPlaylists, store, write],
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
      renamePlaylist: (id, name) => update(id, () => ({ name })),
      setPlaylistShared: (id, shared) => update(id, () => ({ shared })),
      deletePlaylist: async (id) => {
        commit((all) => all.filter((p) => p.id !== id));
        await write(() => store.deletePlaylist(id));
      },
      addSongsToPlaylist: (id, songIds) =>
        update(id, (p) => ({ songs: [...addSongIds(p.songs, songIds)] })),
      removeSongFromPlaylist: (id, songId) =>
        update(id, (p) => ({ songs: p.songs.filter((s) => s !== songId) })),
      moveSongInPlaylist: (id, from, to) =>
        update(id, (p) => ({ songs: moveSongId(p.songs, from, to) })),
    }),
    [
      storeKind,
      isLoading,
      favorites,
      playlists,
      toggleFavorite,
      refresh,
      store,
      update,
      write,
      commit,
    ],
  );

  return <SongLibraryContext.Provider value={value}>{children}</SongLibraryContext.Provider>;
};
