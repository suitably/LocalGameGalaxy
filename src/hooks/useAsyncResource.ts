import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';

/** Loads `T`; give a new function (`useCallback` with the key as deps) to load a new key. */
export type AsyncLoader<T> = () => Promise<T>;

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

interface Settled<T> {
  load: AsyncLoader<T> | null;
  request: number;
  data: T;
  error: unknown;
}

/** True while the result for this loader and request has not arrived yet. */
export function isResourceLoading<T>(
  load: AsyncLoader<T> | null,
  request: number,
  settled: Pick<Settled<T>, 'load' | 'request'>,
): boolean {
  return load !== null && (settled.load !== load || settled.request !== request);
}

/**
 * Async data with `loading` / `error` / `reload` (#846). `load` runs after mount, whenever it
 * changes identity and on `reload()`; `null` turns loading off. Nothing is set synchronously in
 * the effect: `loading` is derived from "no result for the current loader and request yet".
 * A result that arrives after a newer load started is dropped.
 */
export function useAsyncResource<T>(load: AsyncLoader<T> | null, initialData: T): AsyncResource<T> {
  const [request, setRequest] = useState(0);
  const [settled, setSettled] = useState<Settled<T>>(() => ({
    load: null,
    request: 0,
    data: initialData,
    error: null,
  }));
  const lastRequest = useRef(0);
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
    let current = true;
    const settle = (patch: { data: T } | { error: unknown }) => {
      if (!current) return;
      setSettled((prev) =>
        'data' in patch
          ? { load, request, data: patch.data, error: null }
          : { load, request, data: prev.data, error: patch.error },
      );
      resolveWaiters(request);
    };
    new Promise<T>((resolve) => resolve(load())).then(
      (data) => settle({ data }),
      (error: unknown) => settle({ error }),
    );
    return () => {
      current = false;
    };
  }, [load, request, resolveWaiters]);

  useEffect(() => () => resolveWaiters(Infinity), [resolveWaiters]);

  const reload = useCallback(
    () =>
      new Promise<void>((resolve) => {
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
    loading: isResourceLoading(load, request, settled),
    reload,
    setData,
    setError,
  };
}
