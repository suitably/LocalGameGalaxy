import {
  CompanionRequestError,
  type CompanionRequestInit,
} from '../../lib/companion/companionRequest';
import {
  changeSongIds,
  withFavorite,
  type LibraryPlaylist,
  type PlaylistSongChange,
} from './songLibrary';

/** A playlist row of the local store (Melodiq's Dexie `playlists` table has this shape). */
export interface StoredPlaylist {
  id: string;
  name: string;
  songs: string[];
  creatorToken?: string;
  isGlobal?: boolean;
  updatedAt: number;
}

/**
 * Where favourites and playlists live (#636, ADR-0010): the companion server per API user, or this
 * device when a local song folder is used instead (or no companion is active). One interface, so
 * the state hook and UI do not care which one is active.
 */
export interface SongLibraryStore {
  kind: SongLibraryStoreKind;
  getFavorites(): Promise<string[]>;
  /**
   * Makes one song a favourite or not and returns the whole list. Never takes a list from the
   * caller: one that was not loaded, or is out of date, would replace the stored one (#1294).
   */
  setFavorite(songId: string, on: boolean): Promise<string[]>;
  listPlaylists(): Promise<LibraryPlaylist[]>;
  createPlaylist(input: PlaylistInput): Promise<LibraryPlaylist>;
  /** Name and sharing. Only own playlists can be changed; null when the playlist is unknown. */
  updatePlaylist(id: string, patch: PlaylistPatch): Promise<LibraryPlaylist | null>;
  /**
   * Adds, removes or moves songs and returns the playlist as stored; null when it is unknown. Never
   * takes a song list from the caller: another device may have changed it meanwhile (#1314).
   */
  changePlaylistSongs(id: string, change: PlaylistSongChange): Promise<LibraryPlaylist | null>;
  deletePlaylist(id: string): Promise<void>;
}

export type SongLibraryStoreKind = 'companion' | 'local';

interface PlaylistInput {
  name: string;
  songs: string[];
  shared: boolean;
}

export type PlaylistPatch = Partial<Omit<PlaylistInput, 'songs'>>;

export const chooseLibraryStoreKind = (opts: {
  hasLocalFolder: boolean;
  companionActive: boolean;
}): SongLibraryStoreKind => (opts.companionActive && !opts.hasLocalFolder ? 'companion' : 'local');

type Fetcher = <T>(path: string, init?: CompanionRequestInit) => Promise<T>;

const BASE = '/api/melodiq/library';
/** The server answers these requests at once; without a limit one lost answer stops all changes. */
const TIMEOUT_MS = 15_000;

/** The list of a favourites answer; throws when it is none (e.g. a proxy's page). */
const favoriteIds = (answer: unknown): string[] => {
  const ids = (answer as { songIds?: unknown } | null)?.songIds;
  if (!Array.isArray(ids)) throw new Error('No favourites in the answer');
  return ids as string[];
};

/** A changed playlist; throws when the answer is none (e.g. a proxy's page). */
const playlistOf = (answer: unknown): LibraryPlaylist => {
  if (!Array.isArray((answer as Partial<LibraryPlaylist> | null)?.songs)) {
    throw new Error('No playlist in the answer');
  }
  return answer as LibraryPlaylist;
};

/** The request for one change to a playlist's songs. */
const songRequest = (
  change: PlaylistSongChange,
): [path: string, method: string, body?: unknown] => {
  if (change.type === 'add') return ['/songs', 'POST', { songs: change.songIds }];
  const path = `/songs/${encodeURIComponent(change.songId)}`;
  return change.type === 'remove' ? [path, 'DELETE'] : [path, 'PUT', change.place];
};

/** Runs actions one after the other, also after one that failed. */
const createQueue = () => {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(action: () => Promise<T>): Promise<T> => {
    const result = last.then(action);
    last = result.catch(() => {});
    return result;
  };
};

/** One queue per key, so that a change that waits for its answer holds back only its own list. */
const createQueues = () => {
  const queues = new Map<string, ReturnType<typeof createQueue>>();
  return <T>(key: string, action: () => Promise<T>): Promise<T> => {
    const queue = queues.get(key) ?? createQueue();
    queues.set(key, queue);
    return queue(action);
  };
};

/**
 * Sends the change of one song, and `detour`, which writes the whole list, only when the server has
 * no route for one song. After any other failure the list could undo another device's change (#1340).
 */
const orWithoutRoute = async <T>(change: Promise<T>, detour: () => Promise<T>): Promise<T> => {
  try {
    return await change;
  } catch (e) {
    if (e instanceof CompanionRequestError && e.lacksRoute) return detour();
    throw e;
  }
};

/** Companion server store: `/api/melodiq/library/*`, owned by the API user of the token. */
export function createCompanionLibraryStore(fetcher: Fetcher): SongLibraryStore {
  const read = (path: string) => fetcher<unknown>(`${BASE}${path}`, { timeoutMs: TIMEOUT_MS });
  const send = <T>(path: string, method: string, body?: unknown) =>
    fetcher<T>(`${BASE}${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      timeoutMs: TIMEOUT_MS,
    });
  // One change of a playlist after the other: the detour for older servers below reads and then
  // writes, and the last answer has every change in it
  const inTurn = createQueues();
  /** Null when the server does not know the playlist (any more). */
  const changePlaylist = async (id: string, path: string, method: string, body?: unknown) => {
    try {
      return playlistOf(await send(`/playlists/${encodeURIComponent(id)}${path}`, method, body));
    } catch (e) {
      if (e instanceof CompanionRequestError && e.status === 404 && e.reason) return null;
      throw e;
    }
  };
  const listPlaylists = async () => (await read('/playlists')) as LibraryPlaylist[];
  const getFavorites = async () => favoriteIds(await read('/favorites'));
  return {
    kind: 'companion',
    getFavorites,
    setFavorite: async (songId, on) => {
      const path = `/favorites/${encodeURIComponent(songId)}`;
      // A server from before #1294: change the list as it is there now
      const changeList = async () =>
        send('/favorites', 'PUT', { songIds: withFavorite(await getFavorites(), songId, on) });
      return favoriteIds(await orWithoutRoute(send(path, on ? 'PUT' : 'DELETE'), changeList));
    },
    listPlaylists,
    createPlaylist: (input) => send<LibraryPlaylist>('/playlists', 'POST', input),
    updatePlaylist: (id, patch) => inTurn(id, () => changePlaylist(id, '', 'PUT', patch)),
    changePlaylistSongs: (id, change) =>
      inTurn(id, () =>
        orWithoutRoute(changePlaylist(id, ...songRequest(change)), async () => {
          // A server from before #1314, as in setFavorite: change the songs as they are there now
          const current = (await listPlaylists()).find((p) => p.id === id);
          if (!current) return null;
          const songs = changeSongIds(current.songs, change);
          if (songs === current.songs) return current;
          return changePlaylist(id, '', 'PUT', { songs });
        }),
      ),
    deletePlaylist: async (id) => {
      await send(`/playlists/${encodeURIComponent(id)}`, 'DELETE');
    },
  };
}

/** The part of the Dexie `playlists` table the local store uses. */
export interface PlaylistTable {
  toArray(): Promise<StoredPlaylist[]>;
  put(playlist: StoredPlaylist): Promise<unknown>;
  /** Reads, changes and writes one row in one step, so two tabs cannot undo each other (#1314). */
  update(id: string, change: (row: StoredPlaylist) => void): Promise<unknown>;
  delete(id: string): Promise<void>;
}

export interface LocalLibraryDeps {
  /** Favourites as a JSON array (a `storage.ts` key). */
  favorites: { get(): string | null; set(value: string): void };
  playlists: PlaylistTable;
  newId(): string;
  now?(): number;
}

const parseIds = (raw: string | null): string[] => {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
};

/** Device-only playlists are never shared; entries cached from an old server sync stay read-only. */
const toLibrary = (p: StoredPlaylist): LibraryPlaylist => ({
  id: p.id,
  name: p.name,
  songs: p.songs,
  shared: false,
  mine: !p.isGlobal,
  updatedAt: p.updatedAt,
});

/** Local store: favourites in `storage.ts`, playlists in the existing Dexie `playlists` table. */
export function createLocalLibraryStore(deps: LocalLibraryDeps): SongLibraryStore {
  const now = deps.now ?? Date.now;
  const change = async (id: string, apply: (row: StoredPlaylist) => Partial<StoredPlaylist>) => {
    let changed: LibraryPlaylist | null = null;
    await deps.playlists.update(id, (row) => {
      if (row.isGlobal) return;
      Object.assign(row, apply(row), { updatedAt: now() });
      changed = toLibrary(row);
    });
    return changed as LibraryPlaylist | null;
  };
  return {
    kind: 'local',
    getFavorites: async () => parseIds(deps.favorites.get()),
    setFavorite: async (songId, on) => {
      const songIds = withFavorite(parseIds(deps.favorites.get()), songId, on);
      deps.favorites.set(JSON.stringify(songIds));
      return songIds;
    },
    listPlaylists: async () => (await deps.playlists.toArray()).map(toLibrary),
    createPlaylist: async ({ name, songs }) => {
      const playlist: StoredPlaylist = { id: deps.newId(), name, songs, updatedAt: now() };
      await deps.playlists.put(playlist);
      return toLibrary(playlist);
    },
    updatePlaylist: (id, patch) => change(id, (row) => ({ name: patch.name ?? row.name })),
    changePlaylistSongs: (id, songChange) =>
      change(id, (row) => ({ songs: [...changeSongIds(row.songs, songChange)] })),
    deletePlaylist: (id) => deps.playlists.delete(id),
  };
}
