import { useCallback, useMemo } from 'react';
import { companionRequest } from '../../../lib/companion/companionHttp';
import type { CompanionRequestInit } from '../../../lib/companion/companionRequest';
import {
  createCompanionLibraryStore,
  useStoredLibrary,
  type LibraryPlaylist,
} from '../../../modules/song-library';

const jsonFetch = <T>(path: string, init: CompanionRequestInit = {}) =>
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
  const store = useMemo(() => (enabled ? createCompanionLibraryStore(jsonFetch) : null), [enabled]);
  const { favorites, playlists, toggleFavorite } = useStoredLibrary(store);
  const isFavorite = useCallback((id: string) => favorites.includes(id), [favorites]);
  return { favorites, playlists, isFavorite, toggleFavorite };
}
