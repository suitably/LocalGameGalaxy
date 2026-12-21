/**
 * Storage core [ID: LIB-STORAGE]: keys, `storage` and `sessionStorageSafe`. Leaf module that the feature
 * settings modules import; everyone else imports `./storage` (adds the deprecated delegates).
 * Provides unified, type-safe access to localStorage and app preference configurations.
 */

export { STORAGE_KEYS, STORAGE_PREFIXES } from './storageKeys';

const memoryFallback = new Map<string, string>();
/** Keys whose last write to localStorage failed (quota): the memory copy is the newer one. */
const memoryOnlyKeys = new Set<string>();

function parseJsonOr<T>(val: string | null | undefined, fallback: T): T {
  if (!val) return fallback;
  try {
    const parsed = JSON.parse(val) as T | null;
    return parsed === null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

export const storage = {
  get(key: string, fallback = ''): string {
    try {
      if (memoryOnlyKeys.has(key)) return memoryFallback.get(key) ?? fallback;
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(key) ?? fallback;
      }
      return memoryFallback.get(key) ?? fallback;
    } catch {
      return memoryFallback.get(key) ?? fallback;
    }
  },

  set(key: string, value: string): void {
    memoryFallback.set(key, value);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
      memoryOnlyKeys.delete(key);
    } catch {
      memoryOnlyKeys.add(key);
    }
  },

  remove(key: string): void {
    memoryFallback.delete(key);
    memoryOnlyKeys.delete(key);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch {
      // memory copy already removed
    }
  },

  clear(): void {
    memoryFallback.clear();
    memoryOnlyKeys.clear();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.clear();
      }
    } catch {
      // memory copy already cleared
    }
  },

  getJson<T>(key: string, fallback: T): T {
    return parseJsonOr(this.get(key), fallback);
  },

  /**
   * Like `getJson`, but the parsed value must pass `guard`; a missing key, malformed JSON or a
   * wrong shape returns `fallback`. Use this for persisted state instead of an unchecked cast.
   */
  getValidated<T, F = T>(key: string, guard: (value: unknown) => value is T, fallback: F): T | F {
    const parsed = parseJsonOr<unknown>(this.get(key), undefined);
    return guard(parsed) ? parsed : fallback;
  },

  setJson<T>(key: string, value: T): void {
    this.set(key, JSON.stringify(value));
  },

  get session() {
    return sessionStorageSafe;
  },

  findKeysWithPrefix(prefix: string): string[] {
    const matching: string[] = [];
    try {
      if (typeof localStorage !== 'undefined') {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(prefix)) {
            matching.push(key);
          }
        }
        return matching;
      }
    } catch {
      // fallback below
    }
    for (const key of memoryFallback.keys()) {
      if (key.startsWith(prefix)) {
        matching.push(key);
      }
    }
    return matching;
  },
};

const sessionMemoryFallback = new Map<string, string>();

export const sessionStorageSafe = {
  get(key: string, fallback = ''): string {
    try {
      if (typeof sessionStorage !== 'undefined') {
        return sessionStorage.getItem(key) ?? fallback;
      }
      return sessionMemoryFallback.get(key) ?? fallback;
    } catch {
      return sessionMemoryFallback.get(key) ?? fallback;
    }
  },
  set(key: string, value: string): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(key, value);
      }
      sessionMemoryFallback.set(key, value);
    } catch {
      sessionMemoryFallback.set(key, value);
    }
  },
  remove(key: string): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(key);
      }
      sessionMemoryFallback.delete(key);
    } catch {
      sessionMemoryFallback.delete(key);
    }
  },
  getJson: <T>(key: string, fallback: T): T => parseJsonOr(sessionStorageSafe.get(key), fallback),
  setJson: <T>(key: string, value: T): void => sessionStorageSafe.set(key, JSON.stringify(value)),
};
