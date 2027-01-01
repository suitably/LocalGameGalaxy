import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';

const POLL_MS = 4000;

export interface DeviceList<T> {
  devices: T[];
  error: string | null;
  remove: (id: string) => Promise<void>;
  /** Any other change that answers with the new list. */
  change: (request: () => Promise<T[]>) => Promise<void>;
}

/**
 * A list of paired devices on the connected server, read again when `reloadKey` changes. Empty on
 * an older server without the route. While `pollWhile` holds, it is read again every few seconds.
 * `load`, `drop` and `pollWhile` must keep their identity between renders.
 */
export function useDeviceList<T>(
  load: () => Promise<T[]>,
  drop: (id: string) => Promise<T[]>,
  reloadKey?: number,
  pollWhile?: (devices: T[]) => boolean,
): DeviceList<T> {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);
  // a list asked for before a change of the user is older than its answer
  const changes = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void load().then(
      (list) => !cancelled && setDevices(list),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [load, reloadKey]);

  const polling = pollWhile?.(devices) === true;
  useEffect(() => {
    if (!polling) return;
    let cancelled = false;
    const timer = setInterval(() => {
      const before = changes.current;
      void load().then(
        (list) => !cancelled && before === changes.current && setDevices(list),
        () => undefined,
      );
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [load, polling]);

  const change = useCallback(
    async (request: () => Promise<T[]>) => {
      setError(null);
      changes.current += 1;
      try {
        setDevices(await request());
        changes.current += 1;
      } catch (e: unknown) {
        setError(companionErrorText(t, e));
      }
    },
    [t],
  );
  const remove = useCallback((id: string) => change(() => drop(id)), [change, drop]);

  return { devices, error, remove, change };
}
