import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from './storageCore';

describe('storage under quota errors and odd JSON', () => {
  let store: Record<string, string>;
  let failWrites: boolean;

  beforeEach(() => {
    store = {};
    failWrites = false;
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        if (failWrites) throw new Error('QuotaExceededError');
        store[k] = String(v);
      },
      removeItem: (k: string) => {
        delete store[k];
      },
      clear: () => {
        store = {};
      },
      key: (i: number) => Object.keys(store)[i] ?? null,
      get length() {
        return Object.keys(store).length;
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads back a value whose write hit the quota (kept in memory)', () => {
    failWrites = true;
    storage.set('audit_quota_key', 'fresh');
    expect(storage.get('audit_quota_key', 'fallback')).toBe('fresh');
  });

  it('does not serve a stale value after a failed overwrite', () => {
    store.audit_stale_key = 'old';
    failWrites = true;
    storage.set('audit_stale_key', 'new');
    expect(storage.get('audit_stale_key')).toBe('new');
  });

  it('getJson returns the fallback for a stored JSON null', () => {
    store.audit_null_key = 'null';
    expect(storage.getJson<string[]>('audit_null_key', [])).toEqual([]);
  });
});
