import { useCallback, useEffect, useMemo, useState } from 'react';
import { companionRequest } from '../../../lib/companion/companionHttp';
import {
  createCompanionLibraryStore,
  sortPlaylists,
  toggleFavorite as toggled,
  type LibraryPlaylist,
} from '../../../modules/song-library';

const jsonFetch = <T>(path: string, init: RequestInit = {}) =>
  companionRequest<T>(path, {
    ...init,
    headers: init.body ? { 'Content-Type': 'application/json' } : init.headers,
  });

export interface NotesLibrary {
  favorites: readonly string[];
  playlists: readonly LibraryPlaylist[];
  isFavorite: (songId: string) => boolean;
  toggleFavorite: (songId: string) => void;
}

/**
 * Melodiq's favourites and playlists on the companion server (#636), the same per API user in
 * both games; Notes reads playlists and toggles favourites.
 */
export function useNotesLibrary(enabled: boolean): NotesLibrary {
  const store = useMemo(() => createCompanionLibraryStore(jsonFetch), []);
  const [favorites, setFavorites] = useState<readonly string[]>([]);
  const [playlists, setPlaylists] = useState<readonly LibraryPlaylist[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    Promise.all([store.getFavorites(), store.listPlaylists()])
      .then(([favs, lists]) => {
        if (!live) return;
        setFavorites(favs);
        setPlaylists(sortPlaylists(lists));
      })
      .catch((e: unknown) => console.warn('[NotesLibrary] Loading failed:', e));
    return () => {
      live = false;
    };
  }, [enabled, store]);

  const toggleFavorite = useCallback(
    (songId: string) => {
      const next = toggled(favorites, songId);
      setFavorites(next);
      store.setFavorites(next).catch((e: unknown) => {
        console.warn('[NotesLibrary] Saving favourites failed:', e);
        setFavorites(favorites);
      });
    },
    [store, favorites],
  );
  const isFavorite = useCallback((id: string) => favorites.includes(id), [favorites]);
  return { favorites, playlists, isFavorite, toggleFavorite };
}
