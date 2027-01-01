import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  autoSeparationApi,
  type AutoSeparationStatus,
} from '../../../../lib/companion/autoSeparationApi';
import { companionErrorText } from '../../../../lib/companion/companionErrorText';
import { libraryShareApi } from '../../../../lib/companion/libraryShareApi';
import { remoteSeparationApi } from '../../../../lib/companion/remoteSeparationApi';

const POLL_MS = 3000;

export interface SeparationDevice {
  id: string;
  name: string;
}

/**
 * The automatic separation of the connected server. `status` stays null on a server without it;
 * `devices` are the remembered ones, narrowed to those that can separate when there are several.
 * `reloadKey` changes when a device may have been added.
 */
export function useAutoSeparation(reloadKey: boolean) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<AutoSeparationStatus | null>(null);
  const [devices, setDevices] = useState<SeparationDevice[]>([]);
  const [backlog, setBacklog] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [current, hosts] = await Promise.all([
        autoSeparationApi.status(),
        libraryShareApi.hosts(),
      ]);
      if (cancelled) return;
      setStatus(current);
      setDevices(hosts);
      if (hosts.length < 2) return;
      // asks every device whether it can separate, so it takes longer
      const able = (await remoteSeparationApi.hosts()).filter((host) => host.available);
      if (!cancelled) setDevices(able.map((host) => ({ id: host.hostId, name: host.name })));
    };
    void load().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const active = !!status?.enabled || (status?.items.length ?? 0) > 0;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      void autoSeparationApi.status().then(setStatus, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [active]);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setError(null);
      setBusy(true);
      try {
        await action();
      } catch (e: unknown) {
        setError(companionErrorText(t, e));
      } finally {
        setBusy(false);
      }
    },
    [t],
  );
  const change = (request: () => Promise<AutoSeparationStatus>) =>
    run(async () => setStatus(await request()));

  return {
    status,
    devices,
    error,
    busy,
    /** Songs the backlog holds, while the question to turn on is open. */
    backlog,
    askToEnable: () => run(async () => setBacklog(await autoSeparationApi.backlog())),
    dismiss: () => setBacklog(null),
    enable: () => {
      setBacklog(null);
      return change(() => autoSeparationApi.configure({ enabled: true }));
    },
    configure: (next: Parameters<typeof autoSeparationApi.configure>[0]) =>
      change(() => autoSeparationApi.configure(next)),
    remove: (songId: string) => change(() => autoSeparationApi.remove(songId)),
    retry: (songId: string) => change(() => autoSeparationApi.retry(songId)),
  };
}
