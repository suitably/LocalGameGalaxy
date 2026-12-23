import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';

/**
 * Loads `T`; give a new function (`useCallback` with the key as deps) to load a new key.
 * `signal` is aborted once nobody waits for this load any more (newer load, loader off, unmount);
 * a loader that does more than return its result checks it after every wait (#1300).
 */
export type AsyncLoader<T> = (signal: AbortSignal) => Promise<T>;

export interface AsyncResource<T> {
  /** Result of the last successful load (`initialData` before it); kept while reloading and on failure. */
  data: T;
  /** Error of the last finished load; kept while a new load runs, cleared by a success. */
  error: unknown;
  /** True from the render that starts a load until that load has finished. */
  loading: boolean;
  /** Loads again; resolves when this load (or a newer one) has finished, or on unmount. */
  reload: () => Promise<void>;
  /** Changes `data` between loads (pushed snapshots, results of actions). */
  setData: Dispatch<SetStateAction<T>>;
  /** Changes `error` between loads (e.g. clear it when another source delivered the data). */
  setError: (error: unknown) => void;
}

/** Which load a result belongs to: loader changes (`generation`) and `reload()` calls (`request`). */
interface LoadKey {
  generation: number;
  request: number;
}

interface Settled<T> extends LoadKey {
  data: T;
  error: unknown;
}

/** True while a loader is set and the result for the current load has not arrived yet. */
export function isResourceLoading(hasLoader: boolean, current: LoadKey, settled: LoadKey): boolean {
  return (
    hasLoader && (settled.generation !== current.generation || settled.request !== current.request)
  );
}

/**
 * Async data with `loading` / `error` / `reload` (#846). `load` runs after mount, whenever it
 * changes identity and on `reload()`; `null` turns loading off. Nothing is set synchronously in
 * the effect: `loading` is derived from "no result for the current loader and request yet".
 * A result that arrives after a newer load started is dropped.
 */
export function useAsyncResource<T>(load: AsyncLoader<T> | null, initialData: T): AsyncResource<T> {
  const [request, setRequest] = useState(0);
  // Counts loader changes, so a loader that comes back (A → null → A) still counts as a new load.
  const [loader, setLoader] = useState({ load, generation: 0 });
  if (loader.load !== load) setLoader({ load, generation: loader.generation + 1 });
  const generation = loader.load === load ? loader.generation : loader.generation + 1;
  const [settled, setSettled] = useState<Settled<T>>(() => ({
    generation: -1,
    request: 0,
    data: initialData,
    error: null,
  }));
  const lastRequest = useRef(0);
  const unmounted = useRef(false);
  const waiters = useRef<{ request: number; resolve: () => void }[]>([]);

  const resolveWaiters = useCallback((upTo: number) => {
    const done = waiters.current.filter((w) => w.request <= upTo);
    waiters.current = waiters.current.filter((w) => w.request > upTo);
    for (const w of done) w.resolve();
  }, []);

  useEffect(() => {
    if (!load) {
      resolveWaiters(request);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const settle = (patch: { data: T } | { error: unknown }) => {
      if (signal.aborted) return;
      setSettled((prev) =>
        'data' in patch
          ? { generation, request, data: patch.data, error: null }
          : { generation, request, data: prev.data, error: patch.error },
      );
      resolveWaiters(request);
    };
    new Promise<T>((resolve) => resolve(load(signal))).then(
      (data) => settle({ data }),
      (error: unknown) => settle({ error }),
    );
    return () => controller.abort();
  }, [load, generation, request, resolveWaiters]);

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      resolveWaiters(Infinity);
    };
  }, [resolveWaiters]);

  const reload = useCallback(
    () =>
      new Promise<void>((resolve) => {
        if (unmounted.current) {
          resolve();
          return;
        }
        lastRequest.current += 1;
        waiters.current.push({ request: lastRequest.current, resolve });
        setRequest(lastRequest.current);
      }),
    [],
  );

  const setData = useCallback<Dispatch<SetStateAction<T>>>((action) => {
    setSettled((prev) => ({
      ...prev,
      data: typeof action === 'function' ? (action as (p: T) => T)(prev.data) : action,
    }));
  }, []);

  const setError = useCallback((error: unknown) => {
    setSettled((prev) => ({ ...prev, error }));
  }, []);

  return {
    data: settled.data,
    error: settled.error,
    loading: isResourceLoading(load !== null, { generation, request }, settled),
    reload,
    setData,
    setError,
  };
}
