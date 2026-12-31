import { useSyncExternalStore } from 'react';
import type { SongMeta } from '../db';

/** Most songs start sooner; a sign for them would only flicker. */
export const STARTING_SIGN_DELAY_MS = 300;

/** The start under way; `isShown` once it took `STARTING_SIGN_DELAY_MS`. */
let current: { song: SongMeta; isShown: boolean } | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function set(next: typeof current) {
  current = next;
  listeners.forEach((l) => l());
}

/**
 * Marks the song the host is starting (#2209), in place of an older one. The returned function ends
 * the mark; it does nothing once a newer start took over. A second tap on the same song keeps its
 * sign on screen.
 */
export function markSongStarting(song: SongMeta): () => void {
  const mark = { song, isShown: current?.song.id === song.id && current.isShown };
  set(mark);
  const timer = setTimeout(() => {
    if (current !== mark) return;
    mark.isShown = true;
    listeners.forEach((l) => l());
  }, STARTING_SIGN_DELAY_MS);
  return () => {
    clearTimeout(timer);
    if (current === mark) set(null);
  };
}

/** Whether the host is starting a song, from the first moment on. */
export const isSongStarting = (): boolean => current !== null;

/** `isSongStarting` for controls that wait for the end of the start. */
export const useIsAnySongStarting = (): boolean =>
  useSyncExternalStore(subscribe, isSongStarting, isSongStarting);

const shownSong = () => (current?.isShown ? current.song : null);

/** The song that is starting, once that takes long enough to be shown; null on phones. */
export const useStartingSong = (): SongMeta | null => useSyncExternalStore(subscribe, shownSong);

/** Whether this song of a list is the one; only the rows it concerns render again. */
export const useIsSongStarting = (id: unknown): boolean =>
  useSyncExternalStore(subscribe, () => id !== undefined && shownSong()?.id === id);
