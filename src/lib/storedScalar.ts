/**
 * One stored scalar setting with a module-level cache [ID: LIB-STORED-SCALAR]
 *
 * `get` reads storage once and then serves the cache, so a render loop may call it every frame
 * (a change on another tab applies after a reload). For object settings use `useStoredSettings`.
 */
import { storage } from './storage';

export function createStoredScalar<T extends string | number | boolean>(
  key: string,
  parse: (raw: string | null) => T,
  serialize: (value: T) => string = String,
) {
  let cached: T | null = null;
  const listeners = new Set<() => void>();
  return {
    get: (): T => (cached ??= parse(storage.get(key))),
    set: (value: T) => {
      cached = value;
      storage.set(key, serialize(value));
      listeners.forEach((fn) => fn());
    },
    /** Calls `fn` after every `set` on this page; returns the unsubscribe. */
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    /** Forgets the cache (tests). */
    reset: () => {
      cached = null;
    },
  };
}

/** A stored on/off flag (`'1'` / `'0'`), off by default. */
export const createStoredFlag = (key: string) =>
  createStoredScalar<boolean>(
    key,
    (raw) => raw === '1',
    (on) => (on ? '1' : '0'),
  );
