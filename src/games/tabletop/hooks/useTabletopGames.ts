/**
 * Hook for managing Tabletop games via BYOG server or local File System API [ID: HOOK-TABLETOP-GAMES]
 */
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { useUnmountSignal } from '../../../hooks/useUnmountSignal';
import { companionRequest } from '../../../lib/companion/companionHttp';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { rescanTabletopGames } from '../../../lib/companion/tabletopRescan';
import { loadServerGame, type ServerGameEntry } from '../logic/tabletopServerApi';
import { pickAndLoadGameFolder, supportsLocalFolderImport } from '../logic/localFolderImport';
import type { TabletopGameDefinition, TabletopGameSummary } from '../logic/types';
import { companionConnection } from '../../../lib/companion/companionSettings';
import { onServerConnectionChanged } from '../../../lib/companion/companionSettingsEvents';

const NO_GAMES: TabletopGameSummary[] = [];

async function fetchServerGames(): Promise<TabletopGameSummary[]> {
  const rawList = await companionRequest<ServerGameEntry[]>('/api/tabletop/games');
  return rawList.map((entry) => ({
    id: entry.id,
    name: entry.name,
    description: entry.description,
    author: entry.author,
    version: '1.0.0',
    minPlayers: 1,
    maxPlayers: 8,
    supportedModes: ['party_multi_device', 'local_pass_and_play', 'solo'],
    cardCount: entry.cardCount ?? 0,
    widgetCount: entry.widgetCount ?? 0,
    format: entry.format,
    updatedAt: entry.updatedAt ?? Date.now(),
    serverSaved: entry.saved === true,
  }));
}

export function useTabletopGames() {
  const { t } = useTranslation();
  const [supportsLocalFolder] = useState<boolean>(() => supportsLocalFolderImport());
  // Read on every render; `server_connection_updated` re-renders through `reload` (#846).
  const hasServer = companionConnection() !== null;

  /** HTTP failures get a localised text; browser network errors stay raw (see isServerUnreachable). */
  const describeError = useCallback(
    (err: unknown): string => {
      if (err instanceof CompanionRequestError) {
        return err.status === 401
          ? t('games.tabletop.error_invalid_token')
          : t('games.tabletop.error_server_http', { status: err.status });
      }
      return (err instanceof Error && err.message) || t('games.tabletop.error_server_unreachable');
    },
    [t],
  );

  /** `null` until the first list arrived; kept when a later fetch fails. */
  const server = useAsyncResource<TabletopGameSummary[] | null>(
    hasServer ? fetchServerGames : null,
    null,
  );
  const { reload: fetchGames } = server;
  const loading = server.loading;
  const error = hasServer && !loading && server.error ? describeError(server.error) : null;
  const serverConnected = hasServer && server.data !== null && !server.error;
  const games = (hasServer && server.data) || NO_GAMES;

  useEffect(() => {
    const handleUpdate = () => {
      fetchGames();
    };

    const unsubscribe = onServerConnectionChanged(handleUpdate);
    return () => {
      unsubscribe();
    };
  }, [fetchGames]);

  const loadGameFromServer = useCallback(
    (id: string): Promise<TabletopGameDefinition> =>
      loadServerGame(id, t('games.tabletop.imported_game')),
    [t],
  );

  const pickLocalFolder = useCallback(async (): Promise<TabletopGameDefinition> => {
    return pickAndLoadGameFolder(t('games.tabletop.imported_game'));
  }, [t]);

  const [scansAwaited, setScansAwaited] = useState(0);
  const unmountSignal = useUnmountSignal();

  /** Lets the server read its folders again and shows the list of that scan (#2272). */
  const refresh = useCallback(async () => {
    if (companionConnection()) {
      const signal = unmountSignal();
      setScansAwaited((n) => n + 1);
      try {
        await rescanTabletopGames(signal);
      } catch (err) {
        if (!signal?.aborted) console.warn('[useTabletopGames] Rescan failed:', err);
      }
      setScansAwaited((n) => n - 1);
    }
    await fetchGames();
  }, [fetchGames, unmountSignal]);

  return {
    games,
    loading,
    /** `refresh` waits for the server's scan; the list of before stays usable. */
    refreshing: scansAwaited > 0,
    error,
    serverConnected,
    supportsLocalFolder,
    loadGameFromServer,
    pickLocalFolder,
    refresh,
    /** Loads the list only: enough after a change through the server, which knows of it. */
    reload: fetchGames,
  };
}
