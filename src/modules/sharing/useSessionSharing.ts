import { useCallback } from 'react';
import LZString from 'lz-string';
import { shareOrigin } from '../../lib/secondScreen';
import { gameRelayStorage } from '../../lib/push/gameRelayStorage';
import { inviteSeat, reclaimSeat, type SeatedPlayer } from '../player-management';
import type { SessionPlayerItem } from './ShareSessionLinksDialog';
import { buildSessionLink, pickQrLink } from './sessionLink';
import { ensureRoomKey, getRoomKey } from '../sync/roomKeys';

export interface UseSessionSharingOptions<TGame, TSnapshot, TPlayer extends SeatedPlayer> {
  game: (TGame & { id: string; players: TPlayer[] }) | null;
  basePath: string; // e.g., '/games/guessart'
  /** Snapshot carried by a player's link. */
  buildSnapshot: (updatedPlayers: TPlayer[]) => TSnapshot;
  onPlayerChanged?: () => void;
  /** Legacy per-device lists (games not on player seats yet). */
  removeLocalPlayerId?: (gameId: string, playerId: string) => void;
  addLocalPlayerId?: (gameId: string, playerId: string) => void;
  /**
   * Applies the change to the players as they are stored (`game` may be older) and returns the
   * saved state, which is then published.
   */
  updateGameDetails: (
    gameId: string,
    details: { players: (stored: TPlayer[]) => TPlayer[] },
  ) => Promise<TSnapshot>;
  publishSync: (gameId: string, snapshot: TSnapshot) => Promise<unknown> | void;
}

export function useSessionSharing<TGame, TSnapshot, TPlayer extends SeatedPlayer>({
  game,
  basePath,
  buildSnapshot,
  onPlayerChanged,
  removeLocalPlayerId,
  addLocalPlayerId,
  updateGameDetails,
  publishSync,
}: UseSessionSharingOptions<TGame, TSnapshot, TPlayer>) {
  const buildPlayerLink = useCallback(
    (playerId: string, withSnapshot = true) => {
      if (!game) return '';
      const playerObj = game.players.find((p) => p.id === playerId);
      return buildSessionLink({
        appUrl: `${shareOrigin()}${window.location.pathname}`,
        basePath,
        gameId: game.id,
        playerId,
        // The link carries the player as invited, so the opening device takes the seat.
        data: withSnapshot
          ? LZString.compressToEncodedURIComponent(
              JSON.stringify(buildSnapshot(inviteSeat(game.players, playerId))),
            )
          : undefined,
        relay: gameRelayStorage.getEffectiveRelay(game.id, playerObj?.relayUrl),
        // A game from before ADR 0009 got its key when the player was marked as remote.
        roomKey: ensureRoomKey(game.id, 'local'),
      });
    },
    [game, basePath, buildSnapshot],
  );

  /** Link for the QR code: without game data once the full link is too long to scan. */
  const buildPlayerQrLink = useCallback(
    (playerId: string) => pickQrLink(buildPlayerLink(playerId), buildPlayerLink(playerId, false)),
    [buildPlayerLink],
  );

  const updateAndSyncPlayer = useCallback(
    async (playerId: string, isRemote: boolean, isHost: boolean) => {
      if (!game) return;
      // A game from before ADR 0009: its first key. Here and not with the link, which is also built
      // while rendering. What the brokers keep is of no use with it, so the state goes out again.
      const isFirstKey = isRemote && !getRoomKey(game.id);
      if (isFirstKey) ensureRoomKey(game.id, 'local');
      const staysSeated = isRemote && isHost;
      if (staysSeated && !isFirstKey) return;

      if (!isRemote) addLocalPlayerId?.(game.id, playerId);
      else if (!staysSeated) removeLocalPlayerId?.(game.id, playerId);

      // Sharing invites the player; "play here" takes the seat back on this device.
      let changed = false;
      const changeSeat = (stored: TPlayer[]) => {
        if (staysSeated) return stored;
        const players = isRemote ? inviteSeat(stored, playerId) : reclaimSeat(stored, playerId);
        changed = players.some((p, i) => p !== stored[i]);
        return players;
      };

      try {
        const snapshot = await updateGameDetails(game.id, { players: changeSeat });
        // Sharing an already invited or joined player again (copy after QR) changes nothing.
        if (!changed && !isFirstKey) return;
        // Not awaited: without a reachable broker the publish waits, the dialog must not.
        Promise.resolve(publishSync(game.id, snapshot)).catch(() => {});
      } catch (e) {
        console.warn(
          `[useSessionSharing] Failed to mark player ${isRemote ? 'remote' : 'local'} in db:`,
          e,
        );
      }
      onPlayerChanged?.();
    },
    [game, onPlayerChanged, removeLocalPlayerId, addLocalPlayerId, updateGameDetails, publishSync],
  );

  const markPlayerRemote = useCallback(
    (playerId: string) =>
      updateAndSyncPlayer(playerId, true, !!game?.players[0] && playerId === game.players[0].id),
    [updateAndSyncPlayer, game],
  );

  const markPlayerLocal = useCallback(
    (playerId: string) => updateAndSyncPlayer(playerId, false, false),
    [updateAndSyncPlayer],
  );

  return {
    buildPlayerLink,
    buildPlayerQrLink,
    markPlayerRemote,
    markPlayerLocal,
  };
}

export const buildShareSessionDialogProps = <
  TGame extends { id: string; players: SessionPlayerItem[]; name?: string },
>(
  game: TGame | null,
  isPlayerLocal: (playerId: string) => boolean,
  buildPlayerLink: (playerId: string) => string,
  markPlayerRemote: (playerId: string) => void,
  markPlayerLocal: (playerId: string) => void,
  open: boolean,
  onClose: () => void,
  sessionTitle: string,
  shareMessageTitle: string,
) => {
  if (!game) return null;
  return {
    open,
    onClose,
    sessionId: game.id,
    isPlayerLocal,
    buildLink: buildPlayerLink,
    onMarkPlayerRemote: markPlayerRemote,
    onMarkPlayerLocal: markPlayerLocal,
    players: game.players,
    sessionTitle,
    shareMessageTitle,
  };
};
