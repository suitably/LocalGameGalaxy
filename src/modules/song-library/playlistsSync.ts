import { sortPlaylists, type LibraryPlaylist } from './songLibrary';

/** The playlists as shown, and which loaded lists are too old to replace them (#1317). */
export interface PlaylistsSync {
  /** The latest playlists, also right after a change and before the next render. */
  getPlaylists(): readonly LibraryPlaylist[];
  subscribe(listener: () => void): () => void;
  /** Changes the shown playlists only. */
  change(apply: (all: readonly LibraryPlaylist[]) => LibraryPlaylist[]): void;
  /** Runs a change of the store; every one goes through here, so that loads know of it. */
  write<T>(action: () => Promise<T>): Promise<T>;
  /**
   * Call before reading the lists and pass the answer to the result. False: a playlist changed
   * meanwhile, so the answer may miss it and is not shown; load again after `writesEnded`.
   */
  beginLoad(): (lists: readonly LibraryPlaylist[]) => boolean;
  /** Resolves when the store has answered the changes under way now, also after a failed one. */
  writesEnded(): Promise<void>;
}

export function createPlaylistsSync(): PlaylistsSync {
  let shown: readonly LibraryPlaylist[] = [];
  let endedWrites = 0;
  const unanswered = new Set<Promise<unknown>>();
  const listeners = new Set<() => void>();

  const show = (lists: readonly LibraryPlaylist[]) => {
    shown = sortPlaylists(lists);
    listeners.forEach((listener) => listener());
  };

  return {
    getPlaylists: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    change: (apply) => show(apply(shown)),
    write: async (action) => {
      const answer = action();
      unanswered.add(answer);
      try {
        return await answer;
      } finally {
        unanswered.delete(answer);
        endedWrites++;
      }
    },
    beginLoad: () => {
      const before = endedWrites;
      return (lists) => {
        if (unanswered.size > 0 || before !== endedWrites) return false;
        show(lists);
        return true;
      };
    },
    writesEnded: async () => void (await Promise.allSettled(unanswered)),
  };
}
