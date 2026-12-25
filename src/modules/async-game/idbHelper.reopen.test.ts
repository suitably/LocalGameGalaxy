/** #1578: the browser may close the database while the page stays open. */
import { forceCloseDatabase, IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseExports } from './idbHelper';

const openDb = (version = 1) =>
  createDatabaseExports('test', version, (event) => {
    if (event.oldVersion < 1)
      (event.target as IDBOpenDBRequest).result.createObjectStore('rows', { keyPath: 'id' });
  });

describe('idbHelper after the connection was closed', () => {
  const factory = () => window.indexedDB;

  beforeEach(() => vi.stubGlobal('window', { indexedDB: new IDBFactory() }));
  afterEach(() => vi.unstubAllGlobals());

  it('opens the database again when the closing was not reported', async () => {
    const db = openDb();
    await db.putItem('rows', { id: 'a' });
    const open = vi.spyOn(factory(), 'open');
    (await db.openDatabase()).close(); // no `close` event
    const [row] = await Promise.all([
      db.getByKey('rows', 'a'),
      db.putItem('rows', { id: 'b' }),
      db.putItem('rows', { id: 'c' }),
    ]);
    expect(row).toEqual({ id: 'a' });
    expect(await db.getAll('rows')).toHaveLength(3);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens it again after a `close` event', async () => {
    const db = openDb();
    const first = await db.openDatabase();
    forceCloseDatabase(first as never);
    await vi.waitFor(async () => expect(await db.openDatabase()).not.toBe(first));
    await db.putItem('rows', { id: 'a' });
    expect(await db.getAll('rows')).toHaveLength(1);
  });

  it('tries only once, and passes other errors on', async () => {
    const db = openDb();
    const connection = await db.openDatabase();
    await expect(db.getAll('missing')).rejects.toMatchObject({ name: 'NotFoundError' });
    expect(await db.openDatabase()).toBe(connection);

    const dead = () => {
      throw new DOMException('closed', 'InvalidStateError');
    };
    const transaction = vi.spyOn(Object.getPrototypeOf(connection), 'transaction');
    transaction.mockImplementation(dead);
    try {
      await expect(db.getAll('rows')).rejects.toMatchObject({ name: 'InvalidStateError' });
      expect(transaction).toHaveBeenCalledTimes(2);
    } finally {
      transaction.mockRestore();
    }
  });

  it('reports an upgrade that another tab blocks, and works once that tab is gone', async () => {
    const otherTab = await openDb().openDatabase();
    otherTab.onversionchange = null; // an app that does not give way
    const db = openDb(2);
    await expect(db.getAll('rows')).rejects.toThrow('blocked by another tab');
    otherTab.close();
    await vi.waitFor(async () => expect(await db.getAll('rows')).toEqual([]));
  });
});
