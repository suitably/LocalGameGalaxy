/**
 * Tabletop IndexedDB Storage Repository [ID: GAME-TABLETOP-STORAGE]
 */
import {
  cursorCollect,
  requestToPromise,
  runWithStore,
  runWithStores,
} from '../../../modules/async-game';
import type { TabletopGameDefinition, TabletopGameSummary } from './types';
import { ROOM_SESSION_MAX_AGE_MS } from '../scripted/logic/sessionStore';

const DB_NAME = 'galaxy_tabletop_db';
const DB_VERSION = 6;
export const STORE_GAMES = 'custom_games';
/** Running games, keyed by `sessionKey()`; v3. */
export const STORE_SESSIONS = 'sessions';
/** Named table states the player saved to resume later (#538), keyed by `id`; v4. */
export const STORE_NAMED_SAVES = 'named_saves';
/** This device's default template per device-only or starter game (#547), keyed by `gameId`; v5. */
export const STORE_LOCAL_TEMPLATES = 'local_templates';
/** Per-device copies of remote images, keyed by URL (#693, `assetCacheStore.ts`); v6. */
export const STORE_ASSET_CACHE = 'asset_cache';

let dbInstance: IDBDatabase | null = null;

export async function openTabletopDb(): Promise<IDBDatabase> {
  if (dbInstance) return dbInstance;

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_GAMES)) {
        const store = db.createObjectStore(STORE_GAMES, { keyPath: 'id' });
        store.createIndex('name', 'name', { unique: false });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_NAMED_SAVES)) {
        db.createObjectStore(STORE_NAMED_SAVES, { keyPath: 'id' }).createIndex('gameId', 'gameId', {
          unique: false,
        });
      }
      if (!db.objectStoreNames.contains(STORE_LOCAL_TEMPLATES)) {
        db.createObjectStore(STORE_LOCAL_TEMPLATES, { keyPath: 'gameId' });
      }
      if (!db.objectStoreNames.contains(STORE_ASSET_CACHE)) {
        db.createObjectStore(STORE_ASSET_CACHE, { keyPath: 'url' });
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onversionchange = () => {
        dbInstance?.close();
        dbInstance = null;
      };
      resolve(dbInstance);
    };

    request.onerror = () => reject(request.error || new Error('Failed to open galaxy_tabletop_db'));
  });
}

/** Copy of a game without assetFiles, so IDB only stores layout/widget snapshot state. */
function withoutAssetFiles(game: TabletopGameDefinition): TabletopGameDefinition {
  const copy = { ...game };
  delete (copy as Partial<TabletopGameDefinition>).assetFiles;
  return copy;
}

/**
 * A record of `custom_games`. `serverCopy` says whether it is the offline copy of a server game
 * (#1348); it stays in the record and never becomes part of a table, a save or an export.
 */
type StoredGame = TabletopGameDefinition & { serverCopy?: boolean };

/** The ids the companion server gives its games; games of this device are named by a slug. */
const SERVER_GAME_ID = /^[0-9a-f]{16}$/;

/** Records written before #1348 say nothing; only their id tells. */
const isCopyRecord = (record: StoredGame): boolean =>
  record.serverCopy ?? SERVER_GAME_ID.test(record.id);

/** `serverCopy` left out keeps what the stored record says; a new record is then a device game. */
export async function saveTabletopGame(
  game: TabletopGameDefinition,
  serverCopy?: boolean,
): Promise<void> {
  return runWithStore(openTabletopDb, STORE_GAMES, 'readwrite', async (store) => {
    const before = await requestToPromise<StoredGame | undefined>(store.get(game.id));
    const updated: StoredGame = {
      ...withoutAssetFiles(game),
      updatedAt: Date.now(),
      serverCopy: serverCopy ?? (before !== undefined && isCopyRecord(before)),
    };
    store.put(updated);
  });
}

/** Whether this device's record of the game is the offline copy of a server game. */
export async function isServerCopy(id: string): Promise<boolean> {
  return runWithStore(openTabletopDb, STORE_GAMES, 'readonly', async (store) => {
    const record = await requestToPromise<StoredGame | undefined>(store.get(id));
    return record !== undefined && isCopyRecord(record);
  });
}

export async function getTabletopGame(id: string): Promise<TabletopGameDefinition | null> {
  return runWithStore(openTabletopDb, STORE_GAMES, 'readonly', async (store) => {
    const res = await requestToPromise<StoredGame | undefined>(store.get(id));
    if (!res) return null;
    const game = withoutAssetFiles(res);
    delete (game as StoredGame).serverCopy;
    return game;
  });
}

export async function listTabletopGames(): Promise<TabletopGameSummary[]> {
  return runWithStore(openTabletopDb, STORE_GAMES, 'readonly', async (store) => {
    const cursorReq = store.openCursor();
    const fullGames = await cursorCollect<TabletopGameDefinition>(cursorReq);

    return fullGames
      .map((g) => {
        let cardCount = 0;
        let widgetCount = 0;
        for (const w of Object.values(g.widgets || {})) {
          widgetCount++;
          if (w.type === 'card') cardCount++;
          else if (w.type === 'deck') cardCount += w.cardIds?.length || 0;
        }

        return {
          id: g.id,
          name: g.name,
          description: g.description,
          author: g.author,
          version: g.version || '1.0.0',
          minPlayers: g.minPlayers ?? 1,
          maxPlayers: g.maxPlayers ?? 8,
          supportedModes: g.supportedModes || ['party_multi_device', 'local_pass_and_play', 'solo'],
          cardCount,
          widgetCount,
          updatedAt: g.updatedAt || 0,
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

/**
 * Deletes a game of this device with everything stored for it: running tables, named saves and the
 * default template. Its id comes from its name, so a later game with that name would otherwise pick
 * them up (#1770). Named saves stay while a server game still lists them under this id (`legacyId`,
 * #1329). The offline copy of a server game leaves tables and saves for the game on the server.
 */
export async function deleteTabletopGame(id: string): Promise<void> {
  const stores = [STORE_GAMES, STORE_LOCAL_TEMPLATES, STORE_SESSIONS, STORE_NAMED_SAVES];
  return runWithStores(openTabletopDb, stores, 'readwrite', async (tx) => {
    const games = tx.objectStore(STORE_GAMES);
    const record = await requestToPromise<StoredGame | undefined>(games.get(id));
    games.delete(id);
    tx.objectStore(STORE_LOCAL_TEMPLATES).delete(id);
    if (record && isCopyRecord(record)) return;

    const sessions = tx.objectStore(STORE_SESSIONS);
    for (const key of (await requestToPromise(sessions.getAllKeys())).map(String)) {
      if (!key.endsWith(`:${id}`)) continue;
      const session = await requestToPromise<TabletopSessionRecord>(sessions.get(key));
      // a key that only ends alike belongs to another game
      if (session.game.id === id) sessions.delete(key);
    }

    const sharing = await cursorCollect<TabletopGameDefinition>(
      games.openCursor(),
      (game) => game.legacyId === id,
    );
    if (sharing.length > 0) return;
    const saves = tx.objectStore(STORE_NAMED_SAVES);
    const saveIds = await requestToPromise(saves.index('gameId').getAllKeys(IDBKeyRange.only(id)));
    for (const saveId of saveIds) saves.delete(saveId);
  });
}

/**
 * Removes only the record of a game and its template. For a copy that the game under another id
 * replaces: that game still lists the saves made under this id.
 */
export async function dropTabletopGameRecord(id: string): Promise<void> {
  const stores = [STORE_GAMES, STORE_LOCAL_TEMPLATES];
  return runWithStores(openTabletopDb, stores, 'readwrite', (tx) => {
    for (const name of stores) tx.objectStore(name).delete(id);
  });
}

export interface TabletopSessionRecord {
  key: string;
  game: TabletopGameDefinition;
  savedAt: number;
}

/** One saved session per party room, or per game when played locally on one device. */
export const sessionKey = (roomId: string | null, gameId: string): string =>
  roomId ? `room:${roomId}:${gameId}` : `local:${gameId}`;

export async function saveTabletopSession(
  key: string,
  game: TabletopGameDefinition,
): Promise<void> {
  const record: TabletopSessionRecord = { key, game, savedAt: Date.now() };
  return runWithStore(openTabletopDb, STORE_SESSIONS, 'readwrite', (store) => {
    store.put(record);
  });
}

export async function getTabletopSession(key: string): Promise<TabletopSessionRecord | null> {
  return runWithStore(openTabletopDb, STORE_SESSIONS, 'readonly', async (store) => {
    const res = await requestToPromise<TabletopSessionRecord | undefined>(store.get(key));
    return res ?? null;
  });
}

/** Whether a table of this game is saved, played locally or in any room. */
export async function hasTabletopSession(gameId: string): Promise<boolean> {
  return runWithStore(openTabletopDb, STORE_SESSIONS, 'readonly', async (store) => {
    const keys = await requestToPromise(store.getAllKeys());
    return keys.some((key) => String(key).endsWith(`:${gameId}`));
  });
}

export async function deleteTabletopSession(key: string): Promise<void> {
  return runWithStore(openTabletopDb, STORE_SESSIONS, 'readwrite', (store) => {
    store.delete(key);
  });
}

/**
 * Removes the tables of party rooms nobody played on for a long time; every party has a new room
 * code, so nothing else would ever delete them (#1769). `keep` is the table being opened.
 */
export async function pruneRoomSessions(keep: string, now = Date.now()): Promise<void> {
  return runWithStore(openTabletopDb, STORE_SESSIONS, 'readwrite', async (store) => {
    // one at a time: a table can hold megabytes of embedded images
    for (const key of await requestToPromise(
      store.getAllKeys(IDBKeyRange.bound('room:', 'room:\uffff')),
    )) {
      if (key === keep) continue;
      const record = await requestToPromise<TabletopSessionRecord>(store.get(key));
      if (now - record.savedAt >= ROOM_SESSION_MAX_AGE_MS) store.delete(key);
    }
  });
}

/** A table state saved under a name on this device (#538). */
export interface TabletopNamedSave {
  id: string;
  gameId: string;
  name: string;
  savedAt: number;
  game: TabletopGameDefinition;
}

export type TabletopNamedSaveMeta = Omit<TabletopNamedSave, 'game'>;

const toSaveMeta = ({ id, gameId, name, savedAt }: TabletopNamedSave): TabletopNamedSaveMeta => ({
  id,
  gameId,
  name,
  savedAt,
});

/** Saves of one game, newest first, without their (large) game state. */
export async function listNamedSaves(gameId: string): Promise<TabletopNamedSaveMeta[]> {
  return runWithStore(openTabletopDb, STORE_NAMED_SAVES, 'readonly', async (store) => {
    const all = await cursorCollect<TabletopNamedSave>(
      store.index('gameId').openCursor(IDBKeyRange.only(gameId)),
    );
    return all.map(toSaveMeta).sort((a, b) => b.savedAt - a.savedAt);
  });
}

export async function getNamedSave(id: string): Promise<TabletopNamedSave | null> {
  return runWithStore(openTabletopDb, STORE_NAMED_SAVES, 'readonly', async (store) => {
    const res = await requestToPromise<TabletopNamedSave | undefined>(store.get(id));
    return res ?? null;
  });
}

/** Stores (or, with an existing id, overwrites) a named save; the game is kept whole like a session. */
export async function putNamedSave(
  save: Omit<TabletopNamedSave, 'savedAt'>,
): Promise<TabletopNamedSaveMeta> {
  const record: TabletopNamedSave = { ...save, savedAt: Date.now() };
  await runWithStore(openTabletopDb, STORE_NAMED_SAVES, 'readwrite', (store) => {
    store.put(record);
  });
  return toSaveMeta(record);
}

export async function deleteNamedSave(id: string): Promise<void> {
  return runWithStore(openTabletopDb, STORE_NAMED_SAVES, 'readwrite', (store) => {
    store.delete(id);
  });
}

/**
 * This device's default template of a device-only or starter game (#547). Kept apart from
 * `custom_games`, so removing it brings back the original game.
 */
export interface TabletopLocalTemplate {
  gameId: string;
  savedAt: number;
  game: TabletopGameDefinition;
}

export async function getLocalTemplate(gameId: string): Promise<TabletopLocalTemplate | null> {
  return runWithStore(openTabletopDb, STORE_LOCAL_TEMPLATES, 'readonly', async (store) => {
    const res = await requestToPromise<TabletopLocalTemplate | undefined>(store.get(gameId));
    return res ?? null;
  });
}

/** Stores the table (kept whole, like a session) as the state new tables of this game start from. */
export async function putLocalTemplate(game: TabletopGameDefinition): Promise<void> {
  const record: TabletopLocalTemplate = { gameId: game.id, savedAt: Date.now(), game };
  return runWithStore(openTabletopDb, STORE_LOCAL_TEMPLATES, 'readwrite', (store) => {
    store.put(record);
  });
}

/** "Reset to original": new tables of this game start from the starter or device game again. */
export async function deleteLocalTemplate(gameId: string): Promise<void> {
  return runWithStore(openTabletopDb, STORE_LOCAL_TEMPLATES, 'readwrite', (store) => {
    store.delete(gameId);
  });
}
