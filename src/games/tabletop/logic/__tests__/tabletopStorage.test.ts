/** Runs the real storage of the Spieltisch on an in-memory IndexedDB (#1614). */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TabletopGameDefinition } from '../types';

const DB_NAME = 'galaxy_tabletop_db';
const SERVER_ID = '0123456789abcdef';

let db: typeof import('../tabletopStorage');
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.resetModules(); // the module keeps its open database
  db = await import('../tabletopStorage');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const game = (id: string, more: Partial<TabletopGameDefinition> = {}) =>
  ({
    id,
    name: id,
    table: { width: 1, height: 1 },
    widgets: {},
    ...more,
  }) as TabletopGameDefinition;
/** Writes a record as it is, like an older version of the app did. */
const putRaw = async (store: string, record: object) => {
  const tx = (await db.openTabletopDb()).transaction(store, 'readwrite');
  tx.objectStore(store).put(record);
  await new Promise((resolve) => (tx.oncomplete = resolve));
};
const saveAt = async (time: number, saved: TabletopGameDefinition) => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(time);
  await db.saveTabletopGame(saved);
  now.mockRestore();
};

describe('the mark of an offline copy of a server game (#1348)', () => {
  it('is off for a new game, whatever its id looks like', async () => {
    await db.saveTabletopGame(game('my-chess'));
    await db.saveTabletopGame(game(SERVER_ID));
    expect(await db.isServerCopy('my-chess')).toBe(false);
    expect(await db.isServerCopy(SERVER_ID)).toBe(false);
    expect(await db.isServerCopy('unknown')).toBe(false);
  });

  it('comes from the id for a record that has none, and stays when it is saved', async () => {
    await putRaw(db.STORE_GAMES, game(SERVER_ID));
    await putRaw(db.STORE_GAMES, game('my-chess'));
    for (const save of [false, true]) {
      if (save) await db.saveTabletopGame(game(SERVER_ID));
      if (save) await db.saveTabletopGame(game('my-chess'));
      expect(await db.isServerCopy(SERVER_ID)).toBe(true);
      expect(await db.isServerCopy('my-chess')).toBe(false);
    }
  });

  it('is kept when a save does not say', async () => {
    for (const mark of [true, false]) {
      await db.saveTabletopGame(game(SERVER_ID), mark);
      await db.saveTabletopGame(game(SERVER_ID));
      expect(await db.isServerCopy(SERVER_ID)).toBe(mark);
    }
  });
});

describe('games of this device', () => {
  it('come back without embedded files and the copy mark', async () => {
    await putRaw(db.STORE_GAMES, {
      ...game('g', { assetFiles: { 'a.png': 'data:,' } }),
      serverCopy: true,
    });
    const loaded = await db.getTabletopGame('g');
    expect(loaded).toEqual(game('g'));
    expect(await db.getTabletopGame('unknown')).toBeNull();
  });

  it('are stored without embedded files and leave the given game as it is', async () => {
    const given = game('g', { assetFiles: { 'a.png': 'data:,' } });
    await db.saveTabletopGame(given);
    expect(given.assetFiles).toEqual({ 'a.png': 'data:,' });
    const tx = (await db.openTabletopDb()).transaction(db.STORE_GAMES);
    const request = tx.objectStore(db.STORE_GAMES).get('g');
    await new Promise((resolve) => (tx.oncomplete = resolve));
    expect(request.result).not.toHaveProperty('assetFiles');
  });

  it('are listed newest first, with their cards counted and defaults filled in', async () => {
    const widgets = {
      deck: { id: 'deck', type: 'deck', cardIds: ['1', '2', '3'] },
      a: { id: 'a', type: 'card' },
      b: { id: 'b', type: 'card' },
      t: { id: 't', type: 'token' },
    } as unknown as TabletopGameDefinition['widgets'];
    await saveAt(1, game('old', { widgets }));
    await saveAt(
      3,
      game('new', { version: '2', minPlayers: 2, maxPlayers: 4, supportedModes: ['solo'] }),
    );
    await saveAt(2, game('middle'));
    const listed = await db.listTabletopGames();
    expect(listed.map((g) => g.id)).toEqual(['new', 'middle', 'old']);
    expect(listed[0]).toMatchObject({
      version: '2',
      minPlayers: 2,
      maxPlayers: 4,
      supportedModes: ['solo'],
      cardCount: 0,
      updatedAt: 3,
    });
    expect(listed[2]).toMatchObject({
      version: '1.0.0',
      minPlayers: 1,
      maxPlayers: 8,
      supportedModes: ['party_multi_device', 'local_pass_and_play', 'solo'],
      cardCount: 5,
      widgetCount: 4,
    });
  });

  it('are deleted with their template, not with the one of another game', async () => {
    for (const id of ['a', 'b']) {
      await db.saveTabletopGame(game(id));
      await db.putLocalTemplate(game(id));
    }
    await db.deleteTabletopGame('a');
    expect(await db.getTabletopGame('a')).toBeNull();
    expect(await db.getLocalTemplate('a')).toBeNull();
    expect(await db.getTabletopGame('b')).not.toBeNull();
    expect(await db.getLocalTemplate('b')).toMatchObject({ gameId: 'b', game: { id: 'b' } });
  });
});

describe('named saves', () => {
  it('are listed for their game only, newest first, without the table', async () => {
    const times = vi.spyOn(Date, 'now');
    for (const [time, id, gameId] of [
      [1, 's1', 'g'],
      [2, 's2', 'g'],
      [3, 's3', 'other'],
    ] as const) {
      times.mockReturnValue(time);
      await db.putNamedSave({ id, gameId, name: id, game: game(gameId) });
    }
    expect(await db.listNamedSaves('g')).toEqual([
      { id: 's2', gameId: 'g', name: 's2', savedAt: 2 },
      { id: 's1', gameId: 'g', name: 's1', savedAt: 1 },
    ]);
    expect(await db.getNamedSave('s1')).toMatchObject({ game: { id: 'g' } });
    await db.deleteNamedSave('s1');
    expect(await db.getNamedSave('s1')).toBeNull();
  });
});

describe('running tables', () => {
  it('are found by key, and per game in any room', async () => {
    const key = db.sessionKey('ROOM', 'g');
    await db.saveTabletopSession(key, game('g'));
    expect(await db.getTabletopSession(key)).toMatchObject({ key, game: { id: 'g' } });
    expect(await db.hasTabletopSession('g')).toBe(true);
    expect(await db.hasTabletopSession('other')).toBe(false);
    await db.deleteTabletopSession(key);
    expect(await db.getTabletopSession(key)).toBeNull();
  });
});

describe('opening the database', () => {
  const STORES = ['asset_cache', 'custom_games', 'local_templates', 'named_saves', 'sessions'];

  it('creates all stores', async () => {
    expect([...(await db.openTabletopDb()).objectStoreNames]).toEqual(STORES);
  });

  it('adds the missing stores to one of an older version and keeps its games', async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 2);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('custom_games', { keyPath: 'id' });
        store.put(game('kept'));
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });
    expect([...(await db.openTabletopDb()).objectStoreNames]).toEqual(STORES);
    expect((await db.getTabletopGame('kept'))?.name).toBe('kept');
  });
});
