/**
 * In-memory stand-in for `./db` (IndexedDB) so repository, catalogue and engine tests run
 * without a browser database. Use with `vi.mock('./db', () => import('./memoryDb.testUtils'))`.
 */
type Row = Record<string, unknown>;

const KEY_PATHS: Record<string, string> = {
  games: 'id',
  rounds: 'id',
  catalogues: 'language',
  metadata: 'key',
};

const stores = new Map<string, Map<string, Row>>();

const storeOf = (name: string): Map<string, Row> => {
  let store = stores.get(name);
  if (!store) {
    store = new Map();
    stores.set(name, store);
  }
  return store;
};

export const STORE_GAMES = 'games';
export const STORE_ROUNDS = 'rounds';
export const STORE_CATALOGUES = 'catalogues';
export const STORE_METADATA = 'metadata';

export const resetMemoryDb = (): void => stores.clear();

const keyOf = (name: string, value: Row): string => String(value[KEY_PATHS[name]]);

/** Writes a row; like the real store, `rounds` takes one round per game and number. */
const writeRow = (name: string, value: Row): string => {
  const key = keyOf(name, value);
  const taken =
    name === STORE_ROUNDS &&
    [...storeOf(name).entries()].some(
      ([id, r]) => id !== key && r.gameId === value.gameId && r.roundNumber === value.roundNumber,
    );
  if (taken) throw new DOMException('byRoundNumber is unique', 'ConstraintError');
  storeOf(name).set(key, structuredClone(value));
  return key;
};

export const openDatabase = async (): Promise<never> => {
  throw new Error('openDatabase is not available in the in-memory test database');
};

export const getByKey = async <T>(name: string, key: string): Promise<T | null> =>
  (storeOf(name).get(String(key)) as T | undefined) ?? null;

export const putItem = async <T extends Row>(name: string, value: T): Promise<string> =>
  writeRow(name, value);

/** Like the real one: nothing gets in between the read and the write. */
export const updateItem = async <T>(
  name: string,
  key: string,
  change: (current: T | null) => T,
): Promise<T> => {
  const current = (storeOf(name).get(String(key)) as T | undefined) ?? null;
  const next = change(current);
  if (next !== current) writeRow(name, next as Row);
  return next;
};

export const clearStore = async (name: string): Promise<void> => {
  storeOf(name).clear();
};

export const getAll = async <T>(
  name: string,
  indexName?: string,
  _query?: unknown,
  direction: 'next' | 'prev' = 'next',
): Promise<T[]> => {
  const rows = [...storeOf(name).values()];
  if (indexName === 'byUpdatedAt') {
    rows.sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)));
  }
  if (direction === 'prev') rows.reverse();
  return rows as T[];
};

interface FakeRequest {
  result?: unknown;
  error?: unknown;
  onsuccess?: () => void;
  onerror?: () => void;
}

/** Minimal `IDBTransaction` double; a failed or thrown change undoes the whole transaction. */
export const withStores = async <T>(
  names: string[],
  _mode: string,
  callback: (transaction: { objectStore: (name: string) => unknown }) => Promise<T> | T,
): Promise<T> => {
  const before = names.map((name) => [name, new Map(storeOf(name))] as const);
  let failure: unknown;
  const run = (action: () => unknown): FakeRequest => {
    const request: FakeRequest = {};
    try {
      request.result = action();
    } catch (error) {
      request.error = failure = error;
    }
    queueMicrotask(() => (request.error ? request.onerror?.() : request.onsuccess?.()));
    return request;
  };
  const objectStore = (name: string) => ({
    get: (key: string) => run(() => storeOf(name).get(String(key))),
    put: (value: Row) => run(() => writeRow(name, value)),
    delete: (key: string) => run(() => void storeOf(name).delete(String(key))),
    index: () => ({
      get: ([gameId, roundNumber]: [string, number]) =>
        run(() =>
          [...storeOf(name).values()].find(
            (r) => r.gameId === gameId && r.roundNumber === roundNumber,
          ),
        ),
      getAllKeys: (gameId: string) =>
        run(() =>
          [...storeOf(name).entries()].filter(([, r]) => r.gameId === gameId).map(([id]) => id),
        ),
    }),
  });
  try {
    const result = await callback({ objectStore });
    if (failure) throw failure;
    return result;
  } catch (error) {
    before.forEach(([name, rows]) => stores.set(name, rows));
    throw error;
  }
};

export const withStore = <T>(
  name: string,
  mode: string,
  callback: (store: unknown) => Promise<T> | T,
): Promise<T> => withStores([name], mode, (tx) => callback(tx.objectStore(name)));
