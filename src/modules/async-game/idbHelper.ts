/** `closed`: a connection from an earlier call that no longer works, so a new one is opened. */
type OpenDatabase = (closed?: IDBDatabase) => Promise<IDBDatabase>;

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

/**
 * One transaction over several stores: all of the callback's changes are written, or none. The
 * callback may await only requests of this transaction: with anything else the browser commits it
 * in between, and an error after that no longer undoes the changes.
 */
export const runWithStores = async <T>(
  openDb: OpenDatabase,
  storeNames: string[],
  mode: IDBTransactionMode,
  callback: (transaction: IDBTransaction) => Promise<T> | T,
): Promise<T> => {
  const db = await openDb();
  let transaction: IDBTransaction;
  try {
    transaction = db.transaction(storeNames, mode);
  } catch (error) {
    // The browser closed the connection (iOS does so in the background, #1578): open it again.
    if ((error as DOMException | null)?.name !== 'InvalidStateError') throw error;
    transaction = (await openDb(db)).transaction(storeNames, mode);
  }
  return new Promise<T>((resolve, reject) => {
    // Listening before the callback runs: it may finish only after the transaction did.
    const committed = new Promise<void>((done) => {
      transaction.oncomplete = () => done();
    });
    // `transaction.error` is set only once it aborted; the request that failed knows the cause.
    transaction.onerror = ({ target }) =>
      reject((target as IDBRequest | null)?.error || new Error('Transaction failed'));
    transaction.onabort = () => reject(transaction.error || new Error('Transaction aborted'));

    const fail = (error: unknown) => {
      reject(error);
      try {
        transaction.abort();
      } catch {
        // Already over: the callback failed after its last request.
      }
    };
    try {
      Promise.resolve(callback(transaction)).then(
        (result) => committed.then(() => resolve(result)),
        fail,
      );
    } catch (error) {
      fail(error);
    }
  });
};

export const runWithStore = <T>(
  openDb: OpenDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  callback: (store: IDBObjectStore, transaction: IDBTransaction) => Promise<T> | T,
): Promise<T> =>
  runWithStores(openDb, [storeName], mode, (transaction) =>
    callback(transaction.objectStore(storeName), transaction),
  );

const createIdbStoreOperations = (openDatabase: OpenDatabase) => {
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
): OpenDatabase => {
  let openRequestPromise: Promise<IDBDatabase> | null = null;
  let connection: IDBDatabase | null = null;
  /** Opens again on the next call, unless that already happened. */
  const forget = (db: IDBDatabase) => {
    if (db !== connection) return;
    connection = null;
    openRequestPromise = null;
  };

  return (closed) => {
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    if (closed) forget(closed);
    if (openRequestPromise) {
      return openRequestPromise;
    }

    openRequestPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName, dbVersion);

      request.onupgradeneeded = createUpgradeHandler;
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new Error(`IndexedDB ${dbName} is blocked by another tab with an older version`));
      };
      request.onsuccess = () => {
        if (blocked)
          request.result.close(); // nobody waits for it any more
        else resolve(request.result);
      };
    })
      .then((db) => {
        connection = db;
        db.onversionchange = () => {
          db.close();
          forget(db);
        };
        db.onclose = () => forget(db);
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
