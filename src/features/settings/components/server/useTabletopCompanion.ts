import { companionErrorText } from '../../../../lib/companion/companionErrorText';
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useUnmountSignal } from '../../../../hooks/useUnmountSignal';
import { companionRequest, jsonBody } from '../../../../lib/companion/companionHttp';
import { rescanTabletopGames } from '../../../../lib/companion/tabletopRescan';
import { isHelperActive } from '../../../../lib/companion/companionSettings';
import { onServerConnectionChanged } from '../../../../lib/companion/companionSettingsEvents';

/** Shape of `GET /api/tabletop/status` (see server/src/plugins/tabletop/routes/games.ts). */
export interface TabletopStatusResponse {
  scanning?: boolean;
  gameCount?: number;
  publicUrl?: string | null;
}

type DirectoriesResponse = string[] | { directories?: string[] } | null;

/** Maps the status response to UI state; the tunnel is active when the server reports a `publicUrl`. */
export function mapTabletopStatus(status: TabletopStatusResponse | null | undefined) {
  return {
    scanning: Boolean(status?.scanning),
    gamesCount: Number(status?.gameCount ?? 0),
    tunnelActive: Boolean(status?.publicUrl),
  };
}

const directoriesOf = (data: DirectoriesResponse): string[] | null =>
  Array.isArray(data) ? data : (data?.directories ?? null);

export interface TabletopCompanionState {
  isServerActive: boolean;
  directories: string[];
  scanning: boolean;
  gamesCount: number;
  tunnelActive: boolean;
  loading: boolean;
  actionLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  rescan: () => Promise<void>;
  addDirectory: (path: string) => Promise<void>;
  removeDirectory: (path: string) => Promise<void>;
}

export function useTabletopCompanion(): TabletopCompanionState {
  const { t } = useTranslation();
  const [isServerActive, setIsServerActive] = useState(() => isHelperActive());
  const [directories, setDirectories] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [gamesCount, setGamesCount] = useState(0);
  const [tunnelActive, setTunnelActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unmountSignal = useUnmountSignal();

  const loadData = useCallback(async () => {
    if (!isHelperActive()) {
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const [statusRes, configRes] = await Promise.allSettled([
        companionRequest<TabletopStatusResponse>('/api/tabletop/status'),
        companionRequest<DirectoriesResponse>('/api/tabletop/config'),
      ]);

      if (statusRes.status === 'fulfilled') {
        const mapped = mapTabletopStatus(statusRes.value);
        setScanning(mapped.scanning);
        setGamesCount(mapped.gamesCount);
        setTunnelActive(mapped.tunnelActive);
      }

      if (configRes.status === 'fulfilled') {
        setDirectories(directoriesOf(configRes.value) ?? []);
      }

      // `allSettled` never throws: without this, a failed load looks like an empty library (#1590)
      const failed = [statusRes, configRes].find((res) => res.status === 'rejected');
      if (failed) {
        const text = t('settings.companion_tabletop_error_load');
        setError(`${text}: ${companionErrorText(t, failed.reason)}`);
      }
    } catch (err: unknown) {
      setError(companionErrorText(t, err, t('settings.companion_tabletop_error_load')));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const handleUpdate = () => {
      const active = isHelperActive();
      setIsServerActive(active);
      if (active) {
        loadData();
      }
    };

    handleUpdate();
    return onServerConnectionChanged(handleUpdate);
  }, [loadData]);

  const addDirectory = useCallback(
    async (dirPath: string) => {
      const trimmed = dirPath.trim();
      if (!trimmed) return;
      setActionLoading(true);
      setError(null);
      try {
        const data = await companionRequest<DirectoriesResponse>(
          '/api/tabletop/config/directories',
          jsonBody('POST', { directory: trimmed, path: trimmed }),
        );
        const dirs = directoriesOf(data);
        if (dirs) {
          setDirectories(dirs);
        } else {
          await loadData();
        }
      } catch (err: unknown) {
        setError(companionErrorText(t, err, t('settings.companion_tabletop_error_add_dir')));
      } finally {
        setActionLoading(false);
      }
    },
    [loadData, t],
  );

  const removeDirectory = useCallback(
    async (dirPath: string) => {
      setActionLoading(true);
      setError(null);
      try {
        const data = await companionRequest<DirectoriesResponse>(
          '/api/tabletop/config/directories',
          jsonBody('DELETE', { directory: dirPath, path: dirPath }),
        );
        const dirs = directoriesOf(data);
        if (dirs) {
          setDirectories(dirs);
        } else {
          await loadData();
        }
      } catch (err: unknown) {
        setError(companionErrorText(t, err, t('settings.companion_tabletop_error_remove_dir')));
      } finally {
        setActionLoading(false);
      }
    },
    [loadData, t],
  );

  const rescan = useCallback(async () => {
    const signal = unmountSignal();
    setActionLoading(true);
    setError(null);
    try {
      await rescanTabletopGames(signal);
      await loadData();
    } catch (err: unknown) {
      if (signal?.aborted) return;
      setError(companionErrorText(t, err, t('settings.companion_tabletop_error_rescan')));
    } finally {
      setActionLoading(false);
    }
  }, [loadData, t, unmountSignal]);

  return {
    isServerActive,
    directories,
    scanning,
    gamesCount,
    tunnelActive,
    loading,
    actionLoading,
    error,
    refresh: loadData,
    rescan,
    addDirectory,
    removeDirectory,
  };
}
