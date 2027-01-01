import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { useNotify } from '../../../hooks/notifyContextCore';
import { LocalGameEngine } from '../logic/engine';
import { guessArtMailbox, guessArtPublisher } from '../logic/guessArtMailbox';
import { parseGameUrlParams } from '../../../modules/sharing';
import { gameRelayStorage } from '../../../lib/push/gameRelayStorage';
import { playerAssignment } from '../logic/playerAssignment';
import { getTurnPlayers } from '../logic/turnUtils';
import { guessArtNotificationService } from '../logic/notificationService';
import { shareMove } from '../logic/shareMove';
import { turnErrorCode, turnErrorText } from '../logic/turnError';
import { guessArtTurnPushes } from '../logic/turnPushes';
import { useGuessArtSeats } from './useGuessArtSeats';
import { useRoomKey } from '../../../modules/sync';
import type {
  GameSnapshot,
  GuessArtGameRecord,
  GuessArtRound,
  HintResult,
  SelectWordPayload,
} from '../logic/types';

export interface UseGuessArtGameResult {
  game: GuessArtGameRecord | null;
  round: GuessArtRound | null;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
  selectWord: (payload: SelectWordPayload) => Promise<void>;
  submitDrawing: (canvasData: string) => Promise<void>;
  submitGuess: (guess: string) => Promise<{ correct: boolean }>;
  requestHint: () => Promise<{ hint?: HintResult; exhausted?: boolean }>;
  updateGameDetails: (payload: {
    name?: string;
    players?: { id: string; name: string }[];
  }) => Promise<void>;
}

export const useGuessArtGame = (gameId: string | null, language: string): UseGuessArtGameResult => {
  const { t } = useTranslation();
  const notify = useNotify();
  const loadGame = useMemo(
    () => (gameId ? () => LocalGameEngine.getGameSnapshot(gameId, language) : null),
    [gameId, language],
  );
  const snapshot = useAsyncResource<GameSnapshot | null>(loadGame, null);
  const { setData: setSnapshot, reload: loadSnapshot } = snapshot;
  // Only the snapshot of the open game counts (another game's stays until this one loaded).
  const current = gameId && snapshot.data?.game.id === gameId ? snapshot.data : null;
  const game = current?.game ?? null;
  const round = current?.round ?? null;
  /** An action (select word, draw, guess, details) is running. */
  const [busy, setLoading] = useState(false);
  const [actionError, setError] = useState<Error | null>(null);
  const loading = snapshot.loading || busy;
  const loadError = snapshot.error
    ? snapshot.error instanceof Error
      ? snapshot.error
      : new Error('Failed to load game')
    : null;
  const error = actionError ?? loadError;

  // 1. Game-Scoped Relay Parsing (Session only, without polluting global storage)
  useEffect(() => {
    if (!gameId || typeof window === 'undefined') return;
    try {
      const params = parseGameUrlParams();
      const relay = params.get('gameRelay') || params.get('relay');
      if (relay) {
        gameRelayStorage.setGameRelay(gameId, relay);
      }
    } catch {
      // Ignore parse errors
    }
  }, [gameId]);

  // 2. This device's seats: push registration, channels, "joined" notices
  const applySnapshot = useCallback(
    (snap: GameSnapshot) => {
      setSnapshot({ game: snap.game, round: snap.round });
    },
    [setSnapshot],
  );
  const { noteJoined } = useGuessArtSeats(game, language, applySnapshot);

  // With a new key the kept state comes again, and the publisher has to wait for it again.
  const roomKey = useRoomKey(gameId);

  // Subscribe to ephemeral mailbox and track active screen game
  useEffect(() => {
    if (!gameId) {
      guessArtNotificationService.setActiveScreenGameId(null);
      return;
    }

    guessArtNotificationService.setActiveScreenGameId(gameId);

    const unsubListener = guessArtMailbox.subscribe(
      gameId,
      async (remoteSnapshot, snapshotGameId, timestamp) => {
        if (snapshotGameId === gameId) {
          try {
            const importResult = await LocalGameEngine.importSnapshot(remoteSnapshot, language);
            guessArtPublisher.received(gameId);
            if (importResult.ahead) guessArtPublisher.request(gameId); // repairs what the broker keeps
            if (importResult.updated) {
              // Not awaited: without a service worker it may never end, and the next state waits (#1489).
              guessArtNotificationService
                .notifyAfterRemoteImport(importResult, timestamp, gameId)
                .catch((err) => console.warn('[useGuessArtGame] Notification failed:', err));
            }

            noteJoined(importResult.joined);
            // Show the merged state (own seats and channels kept), not the raw incoming one.
            setSnapshot({ game: importResult.game, round: importResult.round });
          } catch (err) {
            console.warn('[useGuessArtGame] Error processing incoming snapshot:', err);
          }
        }
      },
    );

    const stopWatching = guessArtPublisher.watch(gameId);
    const stopResuming = guessArtTurnPushes.watch(gameId);

    // Re-sync from local database when user returns to the tab/app
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadSnapshot();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubListener();
      stopWatching();
      stopResuming();
      guessArtNotificationService.setActiveScreenGameId(null);
    };
  }, [gameId, language, loadSnapshot, roomKey, setSnapshot]);

  /**
   * Keeps why an action failed. When the turn was already played elsewhere, the state as it is now
   * replaces the screen, so the reason comes as a toast that outlives it.
   */
  const noteFailure = useCallback(
    async (err: unknown, fallback: string) => {
      console.error(`[useGuessArtGame] ${fallback}:`, err);
      setError(err instanceof Error ? err : new Error(fallback));
      if (turnErrorCode(err) !== 'turn_over') return;
      notify(turnErrorText(t, err), 'info');
      await loadSnapshot();
    },
    [loadSnapshot, notify, t],
  );

  const selectWord = useCallback(
    async (payload: SelectWordPayload) => {
      if (!gameId) return;
      setLoading(true);
      setError(null);
      try {
        const result = await LocalGameEngine.selectWord(gameId, payload, language);
        setSnapshot({ game: result.game, round: result.round });
        shareMove(result);
      } catch (err) {
        await noteFailure(err, 'Failed to select word');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [gameId, language, noteFailure, setSnapshot],
  );

  const submitDrawing = useCallback(
    async (canvasData: string) => {
      if (!gameId) return;
      setLoading(true);
      setError(null);
      try {
        const result = await LocalGameEngine.submitDrawing(gameId, canvasData, language);
        if (result.round?.id) {
          guessArtNotificationService.markRoundDrawnLocally(result.round.id);
        }

        // If this drawer was claimed temporarily for this turn, release claim and restore to remote!
        const drawerId = result.round?.drawnById || round?.drawnById;
        // Not the round's flag: the player may draw on their own phone after a guess made here.
        const wasTemporaryClaim = drawerId
          ? playerAssignment.isTurnClaimedTemporarily(gameId, drawerId)
          : false;

        if (drawerId && wasTemporaryClaim) {
          playerAssignment.releaseTemporaryClaims(gameId, drawerId);
        }
        setSnapshot({ game: result.game, round: result.round });

        let guesserId = result.round?.guesserId;
        if (!guesserId && result.game && result.round) {
          guesserId = getTurnPlayers(result.game, result.round).guesser?.id;
        }
        shareMove(
          result,
          guesserId
            ? {
                actorId: drawerId,
                targetPlayerId: guesserId,
                actionType: 'guess',
                temporaryClaim: wasTemporaryClaim,
              }
            : undefined,
        );
      } catch (err) {
        await noteFailure(err, 'Failed to submit drawing');
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [gameId, language, noteFailure, round?.drawnById, setSnapshot],
  );

  const submitGuess = useCallback(
    async (guess: string) => {
      if (!gameId) return { correct: false };
      setLoading(true);
      setError(null);
      try {
        const activeGuesserId =
          round?.guesserId || (game && round ? getTurnPlayers(game, round).guesser?.id : undefined);
        const isGuesserClaimedTemporarily = activeGuesserId
          ? playerAssignment.isTurnClaimedTemporarily(gameId, activeGuesserId)
          : false;

        const result = await LocalGameEngine.submitGuess(
          gameId,
          guess,
          language,
          isGuesserClaimedTemporarily,
        );
        setSnapshot({ game: result.game, round: result.round });
        setLoading(false);

        const { correct, ...snap } = result;
        // Word guessed: the next drawer is told. A "play here" claim stays active for this
        // device's whole turn (guess, then pick and draw) and is released by submitDrawing.
        const nextDrawerId = correct ? result.round?.drawnById : undefined;
        shareMove(
          snap,
          nextDrawerId
            ? {
                actorId: activeGuesserId,
                targetPlayerId: nextDrawerId,
                actionType: 'draw',
                temporaryClaim: isGuesserClaimedTemporarily,
              }
            : undefined,
        );

        return { correct };
      } catch (err) {
        setLoading(false);
        await noteFailure(err, 'Failed to submit guess');
        throw err;
      }
    },
    [gameId, language, game, noteFailure, round, setSnapshot],
  );

  const requestHint = useCallback(async () => {
    if (!gameId) return { exhausted: true };
    try {
      const result = await LocalGameEngine.requestHint(gameId, language);
      const { hint, exhausted, ...snap } = result;
      setSnapshot({ game: snap.game, round: snap.round });
      shareMove(snap);
      return { hint, exhausted };
    } catch (err) {
      await noteFailure(err, 'Failed to request hint');
      throw err;
    }
  }, [gameId, language, noteFailure, setSnapshot]);

  const updateGameDetails = useCallback(
    async (payload: { name?: string; players?: { id: string; name: string }[] }) => {
      if (!gameId) return;
      setLoading(true);
      setError(null);
      try {
        const result = await LocalGameEngine.updateGameDetails(gameId, payload, language);
        setSnapshot({ game: result.game, round: result.round });
        setLoading(false);
        guessArtPublisher.request(gameId);
      } catch (err) {
        setLoading(false);
        await noteFailure(err, 'Failed to update game details');
        throw err;
      }
    },
    [gameId, language, noteFailure, setSnapshot],
  );

  return {
    game,
    round,
    loading,
    error,
    refresh: loadSnapshot,
    selectWord,
    submitDrawing,
    submitGuess,
    requestHint,
    updateGameDetails,
  };
};
