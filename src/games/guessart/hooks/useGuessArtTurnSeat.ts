/**
 * Whose turn it is and whether that player is played on this device [ID: HOOK-GUESSART-TURN-SEAT]
 */
import { useCallback, useMemo, useState } from 'react';
import { inviteSeat, reclaimSeat } from '../../../modules/player-management';
import { LocalGameEngine } from '../logic/engine';
import { guessArtPublisher } from '../logic/guessArtMailbox';
import { playerAssignment } from '../logic/playerAssignment';
import { getTurnPlayers } from '../logic/turnUtils';
import type { GuessArtGameRecord, GuessArtRound, PlayerIdentity } from '../logic/types';

/** Saves a seat change and passes it on to the other devices. */
async function changeSeats(
  gameId: string,
  players: (stored: PlayerIdentity[]) => PlayerIdentity[],
) {
  await LocalGameEngine.updateGameDetails(gameId, { players });
  guessArtPublisher.request(gameId);
}

export function useGuessArtTurnSeat(
  game: GuessArtGameRecord | null,
  round: GuessArtRound | null,
  refresh: () => Promise<void>,
) {
  // Temporary "play here" claims live in device storage; bump to re-read them.
  const [claimsVersion, setClaimsVersion] = useState(0);
  const triggerLocalUpdate = useCallback(() => setClaimsVersion((v) => v + 1), []);

  const { drawer, guesser } = getTurnPlayers(game, round);
  const isDrawing = round?.status === 'selecting' || round?.status === 'drawing';
  const activeTurnPlayerId = isDrawing
    ? round?.drawnById || drawer?.id || null
    : guesser?.id || null;

  const seats = useMemo(() => {
    void claimsVersion;
    const isLocal = (id?: string | null) =>
      Boolean(game && id && playerAssignment.isLocal(game, id));
    return {
      isCurrentDrawerLocal: isLocal(drawer?.id),
      isCurrentGuesserLocal: isLocal(guesser?.id),
      isHost: game ? playerAssignment.isHost(game) : true,
      localPlayerIds: game ? playerAssignment.localPlayerIds(game) : [],
      isTemporaryTurn:
        game && activeTurnPlayerId
          ? playerAssignment.isTurnClaimedTemporarily(game.id, activeTurnPlayerId)
          : false,
    };
  }, [game, drawer?.id, guesser?.id, activeTurnPlayerId, claimsVersion]);

  const isCurrentTurnLocal = isDrawing ? seats.isCurrentDrawerLocal : seats.isCurrentGuesserLocal;

  // The first player's seat makes this device the host, so it stays here (#2463).
  const canToggleTurn =
    seats.isHost && !(isCurrentTurnLocal && activeTurnPlayerId === game?.players[0]?.id);

  /** Host only: play another device's player here for this turn. */
  const claimPlayer = useCallback(
    async (playerId: string) => {
      if (!game || !seats.isHost) return;
      if (playerId === game.players[0]?.id) {
        // Given away by an older app version: back for good, this device is the host.
        await changeSeats(game.id, (players) => reclaimSeat(players, playerId));
      } else {
        playerAssignment.claimTurnTemporary(game.id, playerId);
      }
      triggerLocalUpdate();
      await refresh();
    },
    [game, seats.isHost, triggerLocalUpdate, refresh],
  );

  /** Host only: play the current turn here, or hand it back to the remote player. */
  const handleToggleLocalRemote = useCallback(async () => {
    if (!game || !activeTurnPlayerId || !canToggleTurn) return;
    if (!isCurrentTurnLocal) return claimPlayer(activeTurnPlayerId);
    if (seats.isTemporaryTurn) {
      playerAssignment.releaseTemporaryClaims(game.id, activeTurnPlayerId);
    } else {
      // Seated here: hand the player over by inviting them (the share dialog has the link).
      await changeSeats(game.id, (players) => inviteSeat(players, activeTurnPlayerId));
    }
    triggerLocalUpdate();
    await refresh();
  }, [
    game,
    activeTurnPlayerId,
    canToggleTurn,
    isCurrentTurnLocal,
    seats.isTemporaryTurn,
    claimPlayer,
    triggerLocalUpdate,
    refresh,
  ]);

  return {
    activeDrawer: drawer,
    activeGuesser: guesser,
    activeTurnPlayerId,
    isCurrentTurnLocal,
    canToggleTurn,
    ...seats,
    triggerLocalUpdate,
    claimPlayer,
    handleToggleLocalRemote,
  };
}
