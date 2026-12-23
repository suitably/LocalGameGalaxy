import { withFavorite } from './songLibrary';
import type { SongLibraryStore } from './songLibraryStore';

/**
 * The favourites as shown: the list the store last answered with, plus the taps it has not
 * answered yet. Each tap changes one song in the store (#1294), one write after the other.
 */
export interface FavoritesSync {
  getFavorites(): readonly string[];
  subscribe(listener: () => void): () => void;
  /** Call before reading the list and pass the answer to the result: it may be out of date by then. */
  beginLoad(): (songIds: string[]) => void;
  /** Turns the shown heart over; rejects, with the heart turned back, when it was not stored. */
  toggle(songId: string): Promise<void>;
}

export function createFavoritesSync(store: Pick<SongLibraryStore, 'setFavorite'>): FavoritesSync {
  let stored: readonly string[] = [];
  let shown: readonly string[] = [];
  let answeredWrites = 0;
  let lastWrite: Promise<unknown> = Promise.resolve();
  const unanswered = new Map<string, { on: boolean }>();
  const listeners = new Set<() => void>();

  const publish = () => {
    shown = [...unanswered].reduce((ids, [id, tap]) => withFavorite(ids, id, tap.on), stored);
    listeners.forEach((listener) => listener());
  };

  return {
    getFavorites: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    beginLoad: () => {
      const before = answeredWrites;
      return (songIds) => {
        // A write answered meanwhile brought a newer list
        if (before !== answeredWrites) return;
        stored = songIds;
        publish();
      };
    },
    toggle: (songId) => {
      const tap = { on: !shown.includes(songId) };
      unanswered.delete(songId); // the latest tap goes last
      unanswered.set(songId, tap);
      publish();
      const write = lastWrite.then(async () => {
        try {
          stored = await store.setFavorite(songId, tap.on);
          answeredWrites++;
        } finally {
          if (unanswered.get(songId) === tap) unanswered.delete(songId);
          publish();
        }
      });
      lastWrite = write.catch(() => {});
      return write;
    },
  };
}
