import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseExports, requestToPromise, runWithStores } from './idbHelper';

interface Row {
  id: string;
  group: string;
  rank: number;
}
const row = (id: string, group: string, rank: number): Row => ({ id, group, rank });

const openDb = () =>
  createDatabaseExports('test', 1, (event) => {
    const db = (event.target as IDBOpenDBRequest).result;
    db.createObjectStore('rows', { keyPath: 'id' }).createIndex('byRank', 'rank');
    db.createObjectStore('other', { keyPath: 'id' });
  });

describe('idbHelper', () => {
  let db: ReturnType<typeof openDb>;

  beforeEach(() => {
    vi.stubGlobal('window', { indexedDB: new IDBFactory() });
    db = openDb();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stores, reads, lists, deletes and clears rows', async () => {
    for (const r of [row('a', 'x', 2), row('b', 'x', 3), row('c', 'y', 1)])
      await db.putItem('rows', r);
    expect(await db.getByKey('rows', 'a')).toEqual(row('a', 'x', 2));
    expect(await db.getByKey('rows', 'none')).toBeNull();
    const ids = async (...query: [string?, IDBKeyRange?, IDBCursorDirection?]) =>
      (await db.getAll<Row>('rows', ...query)).map((r) => r.id);
    expect(await ids()).toEqual(['a', 'b', 'c']);
    expect(await ids('byRank', undefined, 'prev')).toEqual(['b', 'a', 'c']);
    expect(await ids('byRank', IDBKeyRange.lowerBound(2))).toEqual(['a', 'b']);
    await db.deleteByKey('rows', 'a');
    expect(await ids()).toEqual(['b', 'c']);
    await db.clearStore('rows');
    expect(await ids()).toEqual([]);
  });

  describe('updateItem', () => {
    it('gets null for a missing row and stores what is returned', async () => {
      const change = vi.fn((current: Row | null) => current ?? row('a', 'x', 1));
      expect(await db.updateItem('rows', 'a', change)).toEqual(row('a', 'x', 1));
      expect(change).toHaveBeenCalledWith(null);
      expect(await db.getByKey('rows', 'a')).toEqual(row('a', 'x', 1));
    });

    it('writes nothing when the change throws', async () => {
      await db.putItem('rows', row('a', 'x', 1));
      const failing = db.updateItem<Row>('rows', 'a', (current) => {
        current!.rank = 9;
        throw new Error('refused');
      });
      await expect(failing).rejects.toThrow('refused');
      expect(await db.getByKey('rows', 'a')).toEqual(row('a', 'x', 1));
    });

    it('writes nothing when the same row is returned', async () => {
      await db.putItem('rows', row('a', 'x', 1));
      await db.updateItem<Row>('rows', 'a', (current) => {
        current!.rank = 9;
        return current!;
      });
      expect(await db.getByKey('rows', 'a')).toEqual(row('a', 'x', 1));
    });

    it('lets no other change in between', async () => {
      await db.putItem('rows', row('a', 'x', 0));
      const add = () =>
        db.updateItem<Row>('rows', 'a', (current) => ({ ...current!, rank: current!.rank + 1 }));
      await Promise.all([add(), add(), add()]);
      expect(await db.getByKey('rows', 'a')).toEqual(row('a', 'x', 3));
    });
  });

  describe('runWithStores', () => {
    const both = <T>(callback: (tx: IDBTransaction) => Promise<T> | T) =>
      runWithStores(db.openDatabase, ['rows', 'other'], 'readwrite', callback);
    const stored = async () => [
      ...(await db.getAll<Row>('rows')),
      ...(await db.getAll<Row>('other')),
    ];

    it('writes to all stores and returns the result of the callback', async () => {
      const result = await both((tx) => {
        tx.objectStore('rows').put(row('a', 'x', 1));
        tx.objectStore('other').put(row('b', 'x', 1));
        return 'done';
      });
      expect(result).toBe('done');
      expect(await stored()).toHaveLength(2);
    });

    it('writes to no store when the callback throws or rejects after its first change', async () => {
      const thrown = both((tx) => {
        tx.objectStore('rows').put(row('a', 'x', 1));
        throw new Error('thrown');
      });
      await expect(thrown).rejects.toThrow('thrown');
      const rejected = both(async (tx) => {
        await requestToPromise(tx.objectStore('rows').put(row('a', 'x', 1)));
        throw new Error('rejected');
      });
      await expect(rejected).rejects.toThrow('rejected');
      expect(await stored()).toEqual([]);
    });

    it('rejects when the callback aborts or a write is refused', async () => {
      await expect(both((tx) => tx.abort())).rejects.toThrow('Transaction aborted');
      const twice = both((tx) => {
        tx.objectStore('rows').add(row('a', 'x', 1));
        tx.objectStore('rows').add(row('a', 'x', 2));
      });
      await expect(twice).rejects.toMatchObject({ name: 'ConstraintError' });
      expect(await stored()).toEqual([]);
    });

    /** Waits for something else than a request, so the transaction is committed meanwhile. */
    const late = async (tx: IDBTransaction) => {
      tx.objectStore('rows').put(row('a', 'x', 1));
      await new Promise((done) => setTimeout(done, 20));
    };

    it('ends also when the callback finishes after the transaction (#1613)', async () => {
      const result = await both(async (tx) => {
        await late(tx);
        return 'late';
      });
      expect(result).toBe('late');
      expect(await stored()).toHaveLength(1);
    }, 2000);

    it('passes on an error that comes after the transaction', async () => {
      const failing = both(async (tx) => {
        await late(tx);
        throw new Error('too late');
      });
      await expect(failing).rejects.toThrow('too late');
    }, 2000);
  });
});
