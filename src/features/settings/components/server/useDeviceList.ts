import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';

export interface DeviceList<T> {
  devices: T[];
  error: string | null;
  remove: (id: string) => Promise<void>;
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

  const remove = useCallback(
    async (id: string) => {
      setError(null);
      try {
        setDevices(await drop(id));
      } catch (e: unknown) {
        setError(companionErrorText(t, e));
      }
    },
    [drop, t],
  );

  return { devices, error, remove };
}
