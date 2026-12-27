import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** localStorage / sessionStorage whose writes fail while `full` is set. */
function fakeStorage(state: { full: boolean }, store = new Map<string, string>()): Storage {
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      if (state.full) throw new DOMException('full', 'QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k) => void store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
}

describe('a failed storage write', () => {
  const state = { full: false };
  let warn: ReturnType<typeof vi.spyOn>;
  const load = async () => ({
    ...(await import('./storageCore')),
    ...(await import('./storageWriteFailure')),
  });

  beforeEach(() => {
    state.full = false;
    vi.resetModules(); // the failure is remembered for the session
    vi.stubGlobal('localStorage', fakeStorage(state));
    vi.stubGlobal('sessionStorage', fakeStorage(state));
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('tells the caller whether the value was persisted', async () => {
    const { storage, sessionStorageSafe } = await load();
    expect(storage.set('k', 'v')).toBe(true);
    expect(storage.setJson('k', { a: 1 })).toBe(true);
    expect(sessionStorageSafe.set('k', 'v')).toBe(true);
    state.full = true;
    expect(storage.set('k', 'v2')).toBe(false);
    expect(storage.setJson('k', { a: 2 })).toBe(false);
    expect(sessionStorageSafe.set('k', 'v2')).toBe(false);
    expect(sessionStorageSafe.setJson('k', { a: 2 })).toBe(false);
  });

  it('is logged and announced once per session', async () => {
    const { storage, sessionStorageSafe, STORAGE_KEYS, ...failure } = await load();
    const listener = vi.fn();
    failure.onStorageWriteFailure(listener);
    storage.set(STORAGE_KEYS.LANGUAGE, 'de');
    expect(failure.hasStorageWriteFailed()).toBe(false);

    state.full = true;
    storage.set(STORAGE_KEYS.LANGUAGE, 'en');
    storage.set(STORAGE_KEYS.COLOR_MODE, 'dark');
    sessionStorageSafe.set('k', 'v');
    // never inside the caller's stack: a write may happen while React renders
    expect(listener).not.toHaveBeenCalled();
    await Promise.resolve();

    expect(failure.hasStorageWriteFailed()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0].join(' ')).toContain('lgg_language QuotaExceededError');
  });

  it('does not log the room id in a key', async () => {
    const { storage, STORAGE_PREFIXES } = await load();
    state.full = true;
    storage.set(`${STORAGE_PREFIXES.ROOM_KEY}SECRETROOM`, 'v');
    const line = warn.mock.calls[0].join(' ');
    expect(line).toContain(STORAGE_PREFIXES.ROOM_KEY);
    expect(line).not.toContain('SECRETROOM');
  });

  it('lists a memory-only key by prefix, each key once', async () => {
    const { storage } = await load();
    storage.set('game_a', '1');
    state.full = true;
    storage.set('game_a', '2');
    storage.set('game_b', '1');
    storage.set('other', '1');
    expect(storage.findKeysWithPrefix('game_').sort()).toEqual(['game_a', 'game_b']);
  });

  it('reads the newer session value back, until it is persisted or removed', async () => {
    const { sessionStorageSafe } = await load();
    sessionStorageSafe.set('k', 'old');
    state.full = true;
    sessionStorageSafe.set('k', 'new');
    expect(sessionStorageSafe.get('k')).toBe('new');
    state.full = false;
    sessionStorageSafe.set('k', 'newest');
    expect(sessionStorage.getItem('k')).toBe('newest');
    sessionStorageSafe.remove('k');
    expect(sessionStorageSafe.get('k', 'none')).toBe('none');
  });

  it('never reloads for a chunk error when the reload guard cannot be stored', async () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });
    const { reloadOnceForChunkError, CHUNK_RELOAD_WINDOW_MS } = await import('./chunkReload');
    expect(reloadOnceForChunkError(1000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    state.full = true;
    expect(reloadOnceForChunkError(1000 + CHUNK_RELOAD_WINDOW_MS)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
