import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';

export interface DeviceList<T> {
  devices: T[];
  error: string | null;
  remove: (id: string) => Promise<void>;
  /** Any other change that answers with the new list. */
  change: (request: () => Promise<T[]>) => Promise<void>;
}

/**
 * A list of paired devices on the connected server, read again when `reloadKey` changes. Empty on
 * an older server without the route. `load` and `drop` must keep their identity between renders.
 */
export function useDeviceList<T>(
  load: () => Promise<T[]>,
  drop: (id: string) => Promise<T[]>,
  reloadKey?: number,
): DeviceList<T> {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);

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

  const change = useCallback(
    async (request: () => Promise<T[]>) => {
      setError(null);
      try {
        setDevices(await request());
      } catch (e: unknown) {
        setError(companionErrorText(t, e));
      }
    },
    [t],
  );
  const remove = useCallback((id: string) => change(() => drop(id)), [change, drop]);

  return { devices, error, remove, change };
}
