export const requestToPromise = <T>(request: IDBRequest<T>): Promise<T> => {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
};

export const cursorCollect = <T>(
  request: IDBRequest<IDBCursorWithValue | null>,
  predicate?: (value: T) => boolean,
): Promise<T[]> => {
  return new Promise((resolve, reject) => {
    const results: T[] = [];
    request.onerror = () => reject(request.error || new Error('Cursor iteration failed'));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(results);
        return;
      }
      const val = cursor.value as T;
      if (!predicate || predicate(val)) {
        results.push(val);
      }
      cursor.continue();
    };
  });
};

/** One transaction over several stores: all of the callback's changes are written, or none. */
export const runWithStores = async <T>(
  openDb: () => Promise<IDBDatabase>,
  storeNames: string[],
  mode: IDBTransactionMode,
  callback: (transaction: IDBTransaction) => Promise<T> | T,
): Promise<T> => {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(storeNames, mode);

    let callbackResult: Promise<T> | T;
    try {
      callbackResult = callback(transaction);
    } catch (error) {
      transaction.abort();
      reject(error);
      return;
    }

    if (callbackResult instanceof Promise) {
      callbackResult
        .then((result) => {
          transaction.oncomplete = () => resolve(result);
        })
        .catch((error) => {
          reject(error);
          try {
            transaction.abort();
          } catch {
            // a failed request has already aborted it
          }
        });
    } else {
      transaction.oncomplete = () => resolve(callbackResult);
    }

    transaction.onerror = () => reject(transaction.error || new Error('Transaction failed'));
    transaction.onabort = () => reject(transaction.error || new Error('Transaction aborted'));
  });
};

export const runWithStore = <T>(
  openDb: () => Promise<IDBDatabase>,
  storeName: string,
  mode: IDBTransactionMode,
  callback: (store: IDBObjectStore, transaction: IDBTransaction) => Promise<T> | T,
): Promise<T> =>
  runWithStores(openDb, [storeName], mode, (transaction) =>
    callback(transaction.objectStore(storeName), transaction),
  );

const createIdbStoreOperations = (openDatabase: () => Promise<IDBDatabase>) => {
  const withStore = <T>(
    storeName: string,
    mode: IDBTransactionMode,
    callback: (store: IDBObjectStore, transaction: IDBTransaction) => Promise<T> | T,
  ): Promise<T> => runWithStore(openDatabase, storeName, mode, callback);

  const withStores = <T>(
    storeNames: string[],
    mode: IDBTransactionMode,
    callback: (transaction: IDBTransaction) => Promise<T> | T,
  ): Promise<T> => runWithStores(openDatabase, storeNames, mode, callback);

  const getAll = <T>(
    storeName: string,
    indexName?: string,
    query?: IDBValidKey | IDBKeyRange | null,
    direction: IDBCursorDirection = 'next',
  ): Promise<T[]> =>
    withStore(storeName, 'readonly', (store) => {
      const source = indexName ? store.index(indexName) : store;
      return cursorCollect<T>(source.openCursor(query ?? undefined, direction));
    });

  const getByKey = <T>(storeName: string, key: IDBValidKey): Promise<T | null> =>
    withStore(storeName, 'readonly', async (store) => {
      const result = await requestToPromise(store.get(key));
      return (result as T) ?? null;
    });

  const putItem = <T>(storeName: string, value: T): Promise<IDBValidKey> =>
    withStore(storeName, 'readwrite', (store) => requestToPromise(store.put(value)));

  /**
   * Reads and writes one row in a single transaction, so no other write gets in between.
   * `change` runs inside it: synchronous, `null` for a missing row, a throw writes nothing.
   * Returning the row it was given writes nothing either.
   */
  const updateItem = <T>(
    storeName: string,
    key: IDBValidKey,
    change: (current: T | null) => T,
  ): Promise<T> =>
    withStore(storeName, 'readwrite', async (store) => {
      const current = ((await requestToPromise(store.get(key))) as T | undefined) ?? null;
      const next = change(current);
      if (next !== current) await requestToPromise(store.put(next));
      return next;
    });

  const deleteByKey = (storeName: string, key: IDBValidKey): Promise<void> =>
    withStore(storeName, 'readwrite', async (store) => {
      await requestToPromise(store.delete(key));
    });

  const clearStore = (storeName: string): Promise<void> =>
    withStore(storeName, 'readwrite', async (store) => {
      await requestToPromise(store.clear());
    });

  return {
    withStore,
    withStores,
    getAll,
    getByKey,
    putItem,
    updateItem,
    deleteByKey,
    clearStore,
  };
};

const createOpenDatabase = (
  dbName: string,
  dbVersion: number,
  createUpgradeHandler: (event: IDBVersionChangeEvent) => void,
): (() => Promise<IDBDatabase>) => {
  let openRequestPromise: Promise<IDBDatabase> | null = null;

  return (): Promise<IDBDatabase> => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    if (openRequestPromise) {
      return openRequestPromise;
    }

    openRequestPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(dbName, dbVersion);

      request.onupgradeneeded = createUpgradeHandler;
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
      request.onsuccess = () => resolve(request.result);
    })
      .then((db) => {
        db.onversionchange = () => {
          db.close();
          openRequestPromise = null;
        };
        return db;
      })
      .catch((error) => {
        openRequestPromise = null;
        throw error;
      });

    return openRequestPromise;
  };
};

export const createDatabaseExports = (
  dbName: string,
  dbVersion: number,
  createUpgradeHandler: (event: IDBVersionChangeEvent) => void,
) => {
  const openDatabase = createOpenDatabase(dbName, dbVersion, createUpgradeHandler);
  const ops = createIdbStoreOperations(openDatabase);
  return {
    openDatabase,
    withStore: ops.withStore,
    withStores: ops.withStores,
    getAll: ops.getAll,
    getByKey: ops.getByKey,
    putItem: ops.putItem,
    updateItem: ops.updateItem,
    deleteByKey: ops.deleteByKey,
    clearStore: ops.clearStore,
  };
};
