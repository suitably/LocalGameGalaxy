import { useCallback, useEffect } from 'react';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { LocalGameEngine } from '../logic/engine';
import { guessArtMailbox, guessArtPublisher } from '../logic/guessArtMailbox';
import { guessArtNotificationService } from '../logic/notificationService';
import { guessArtTurnPushes } from '../logic/turnPushes';
import { removeDrawingDraftsOfGame } from '../../../modules/drawing';
import { useLobbyPlayers } from '../../../modules/player-management';
import type { LobbyPlayerItem } from '../../../modules/player-management';
import type { GuessArtGameRecord } from '../logic/types';
import { defaultPlayerNames } from '../../../lib/defaultPlayerName';
import { STORAGE_KEYS } from '../../../lib/storage';
import { ensureRoomKey } from '../../../modules/sync/roomKeys';

export type { LobbyPlayerItem };

export const useGuessArtLobby = () => {
  const {
    players: lobbyPlayers,
    addPlayer,
    removePlayer,
    renamePlayer,
    togglePlayerRemote,
    hasMinPlayers,
  } = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.GUESSART_LOBBY_PLAYERS,
    defaultPlayers: defaultPlayerNames(2),
    legacyStorageKeys: [STORAGE_KEYS.GUESSART_LOBBY_PLAYERS_LEGACY],
    minPlayers: 2,
  });

  const listGames = useCallback(
    () =>
      LocalGameEngine.listGames().then(
        (games) => {
          guessArtMailbox.syncSubscribedChannels(games.map((g) => g.id));
          return games;
        },
        (err: unknown) => {
          console.error('Failed to list GuessArt games', err);
          throw err;
        },
      ),
    [],
  );
  const {
    data: activeGames,
    setData: setActiveGames,
    loading: loadingGames,
    reload: loadActiveGames,
  } = useAsyncResource<GuessArtGameRecord[]>(listGames, []);

  // Listen for background remote snapshots to keep active games list up to date
  useEffect(() => {
    const unsub = guessArtMailbox.subscribeGlobal(async (remoteSnapshot, gameId, timestamp) => {
      // An open game answers by itself. Asked before the import: one that opens meanwhile, as after a
      // tapped link, has not got this state.
      const wasOpen = guessArtNotificationService.getActiveScreenGameId() === gameId;
      try {
        const language = remoteSnapshot.game?.options?.language || 'de';
        const importResult = await LocalGameEngine.importSnapshot(remoteSnapshot, language);
        guessArtPublisher.received(gameId); // the share dialog may be open for it
        // The mailbox delivers a state only once: sent when the game is opened (#1381).
        if (importResult.ahead && !wasOpen) guessArtPublisher.request(gameId);
        if (importResult.updated) {
          // Not awaited: without a service worker it may never end, and the next state waits (#1489).
          guessArtNotificationService
            .notifyAfterRemoteImport(
              importResult,
              timestamp,
              guessArtNotificationService.getActiveScreenGameId(),
            )
            .catch((err) => console.warn('[useGuessArtLobby] Notification failed:', err));
        }

        const games = await LocalGameEngine.listGames();
        setActiveGames(games);
      } catch (err) {
        console.error('Failed to refresh active games on remote snapshot', err);
      }
    });
    return () => {
      unsub();
    };
  }, [setActiveGames]);

  // A move made offline goes out from the list too, its next player is still to be told (#2166).
  useEffect(() => {
    const unsent = activeGames.filter((g) => guessArtTurnPushes.has(g.id));
    const ends = unsent.flatMap(({ id }) => [
      guessArtPublisher.watch(id),
      guessArtTurnPushes.watch(id),
    ]);
    return () => ends.forEach((end) => end());
  }, [activeGames]);

  const createGame = useCallback(
    async (options: {
      name?: string;
      language: string;
      manualWordMode: boolean;
    }): Promise<GuessArtGameRecord> => {
      if (!hasMinPlayers) {
        throw new Error('At least 2 players required');
      }
      const record = await LocalGameEngine.createGame({
        name: options.name,
        players: lobbyPlayers,
        language: options.language,
        manualWordMode: options.manualWordMode,
      });
      ensureRoomKey(record.id, 'local'); // the game's mailbox is end-to-end encrypted (ADR 0009)

      await loadActiveGames();
      return record;
    },
    [hasMinPlayers, lobbyPlayers, loadActiveGames],
  );

  const updateGameDetails = useCallback(
    async (
      gameId: string,
      payload: { name?: string; players?: { id: string; name: string }[] },
      language?: string,
    ) => {
      await LocalGameEngine.updateGameDetails(gameId, payload, language);
      guessArtPublisher.request(gameId); // sent when the game is opened or shared
      await loadActiveGames();
    },
    [loadActiveGames],
  );

  const deleteGame = useCallback(
    async (gameId: string) => {
      await LocalGameEngine.deleteGame(gameId);
      guessArtTurnPushes.forget(gameId);
      void removeDrawingDraftsOfGame(gameId);
      await loadActiveGames();
    },
    [loadActiveGames],
  );

  return {
    lobbyPlayers,
    addPlayer,
    togglePlayerRemote,
    removePlayer,
    renamePlayer,
    activeGames,
    loadingGames,
    createGame,
    updateGameDetails,
    deleteGame,
    loadActiveGames,
  };
};
