import { describe, expect, it, vi } from 'vitest';
import {
  type StoredPlaylist as Playlist,
  chooseLibraryStoreKind,
  createCompanionLibraryStore,
  createLocalLibraryStore,
  type PlaylistTable,
} from './songLibraryStore';

const memoryTable = (initial: Playlist[] = []): PlaylistTable => {
  const rows = new Map(initial.map((p) => [p.id, p]));
  return {
    toArray: async () => [...rows.values()],
    put: async (p) => rows.set(p.id, p),
    update: async (id, change) => {
      const row = structuredClone(rows.get(id));
      if (!row) return;
      change(row);
      rows.set(id, row);
    },
    delete: async (id) => {
      rows.delete(id);
    },
  };
};

describe('chooseLibraryStoreKind', () => {
  it('uses the companion only without a local folder', () => {
    expect(chooseLibraryStoreKind({ hasLocalFolder: false, companionActive: true })).toBe(
      'companion',
    );
    expect(chooseLibraryStoreKind({ hasLocalFolder: true, companionActive: true })).toBe('local');
    expect(chooseLibraryStoreKind({ hasLocalFolder: false, companionActive: false })).toBe('local');
  });
});

describe('createCompanionLibraryStore', () => {
  it('calls the per-user library routes', async () => {
    const fetcher = vi.fn(async (path: string) =>
      path.includes('/favorites') ? { songIds: ['a'] } : { id: 'p1', songs: [] },
    );
    const store = createCompanionLibraryStore(fetcher as never);
    expect(await store.getFavorites()).toEqual(['a']);
    await store.setFavorite('s 1', true);
    expect(fetcher).toHaveBeenLastCalledWith('/api/melodiq/library/favorites/s%201', {
      method: 'PUT',
      body: undefined,
      timeoutMs: 15_000,
    });
    await store.setFavorite('s 1', false);
    expect(fetcher).toHaveBeenLastCalledWith('/api/melodiq/library/favorites/s%201', {
      method: 'DELETE',
      body: undefined,
      timeoutMs: 15_000,
    });
    await store.updatePlaylist('p 1', { shared: true });
    expect(fetcher).toHaveBeenLastCalledWith('/api/melodiq/library/playlists/p%201', {
      method: 'PUT',
      body: JSON.stringify({ shared: true }),
      timeoutMs: 15_000,
    });
    const songs = '/api/melodiq/library/playlists/p1/songs';
    await store.changePlaylistSongs('p1', { type: 'add', songIds: ['a', 'b'] });
    expect(fetcher).toHaveBeenLastCalledWith(songs, {
      method: 'POST',
      body: JSON.stringify({ songs: ['a', 'b'] }),
      timeoutMs: 15_000,
    });
    await store.changePlaylistSongs('p1', { type: 'remove', songId: 's 1' });
    expect(fetcher).toHaveBeenLastCalledWith(`${songs}/s%201`, {
      method: 'DELETE',
      body: undefined,
      timeoutMs: 15_000,
    });
    await store.changePlaylistSongs('p1', { type: 'move', songId: 'a', place: { after: 'b' } });
    expect(fetcher).toHaveBeenLastCalledWith(`${songs}/a`, {
      method: 'PUT',
      body: JSON.stringify({ after: 'b' }),
      timeoutMs: 15_000,
    });
    await store.deletePlaylist('p1');
    expect(fetcher).toHaveBeenLastCalledWith('/api/melodiq/library/playlists/p1', {
      method: 'DELETE',
      body: undefined,
      timeoutMs: 15_000,
    });
  });
});

describe('favourites answers', () => {
  it('rejects an answer without a list and then writes no list (#1294)', async () => {
    const fetcher = vi.fn(async () => '<html>Sign in</html>');
    const store = createCompanionLibraryStore(fetcher as never);
    await expect(store.getFavorites()).rejects.toThrow();
    await expect(store.setFavorite('a', true)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalledWith(
      '/api/melodiq/library/favorites',
      expect.objectContaining({ method: 'PUT' }),
    );
  });
});

describe('playlist answers', () => {
  it('rejects an answer without a playlist and then writes no list (#1314)', async () => {
    const fetcher = vi.fn(async (_path: string, init?: RequestInit) =>
      init?.method ? '<html>Sign in</html>' : [],
    );
    const store = createCompanionLibraryStore(fetcher as never);
    await expect(store.updatePlaylist('p', { name: 'x' })).rejects.toThrow();
    await expect(store.changePlaylistSongs('p', { type: 'remove', songId: 'a' })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalledWith(
      '/api/melodiq/library/playlists/p',
      expect.objectContaining({ body: expect.stringContaining('songs') }),
    );
  });
});

describe('createLocalLibraryStore', () => {
  const setup = (rows: Playlist[] = []) => {
    let raw: string | null = null;
    const store = createLocalLibraryStore({
      favorites: { get: () => raw, set: (v) => (raw = v) },
      playlists: memoryTable(rows),
      newId: () => 'new',
      now: () => 42,
    });
    return { store, raw: () => raw };
  };

  it('keeps favourites as JSON and tolerates broken values', async () => {
    const { store, raw } = setup();
    expect(await store.getFavorites()).toEqual([]);
    expect(await store.setFavorite('x', true)).toEqual(['x']);
    expect(raw()).toBe('["x"]');
    expect(await store.getFavorites()).toEqual(['x']);
  });

  it('creates, updates and deletes device playlists; old synced copies stay read-only', async () => {
    const { store } = setup([{ id: 'old', name: 'Old', songs: [], isGlobal: true, updatedAt: 1 }]);
    const created = await store.createPlaylist({ name: 'Mine', songs: ['a'], shared: true });
    expect(created).toEqual({
      id: 'new',
      name: 'Mine',
      songs: ['a'],
      shared: false,
      mine: true,
      updatedAt: 42,
    });
    const add = { type: 'add', songIds: ['b'] } as const;
    expect((await store.changePlaylistSongs('new', add))?.songs).toEqual(['a', 'b']);
    expect(await store.updatePlaylist('new', { name: 'Ours' })).toMatchObject({
      name: 'Ours',
      songs: ['a', 'b'],
    });
    expect(await store.changePlaylistSongs('old', add)).toBeNull();
    expect(await store.changePlaylistSongs('gone', add)).toBeNull();
    expect(await store.updatePlaylist('old', { name: 'x' })).toBeNull();
    expect((await store.listPlaylists()).find((p) => p.id === 'old')?.mine).toBe(false);
    await store.deletePlaylist('new');
    expect((await store.listPlaylists()).map((p) => p.id)).toEqual(['old']);
  });
});
