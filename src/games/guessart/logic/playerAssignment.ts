import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { pushClient } from '../../../lib/push/pushClient';
import {
  createSeatedAssignment,
  playerSeatStatus,
  type SeatedGame,
} from '../../../modules/player-management';
import { isClaimList, onlyStrings } from './persistedClaims';

const tempClaims = (gameId: string): string[] => {
  const list = storage.getValidated(
    `${STORAGE_PREFIXES.GUESSART_TEMP_LOCAL_PLAYERS}${gameId}`,
    isClaimList,
    [],
  );
  return onlyStrings(list);
};

// `isLocal(game, id)` follows the player's seat; a turn claimed with "play here" counts as local.
const baseAssignment = createSeatedAssignment(STORAGE_PREFIXES.GUESSART_LOCAL_PLAYERS, {
  claimed: (gameId, playerId) => tempClaims(gameId).includes(playerId),
});

/**
 * Did this device create the game? Players who opened a link are `isRemote` on the device that
 * plays them; the creator's own players are not. So every taken seat has to fit that.
 */
const looksCreatedHere = (game: SeatedGame): boolean =>
  game.players.every((player) => {
    const status = playerSeatStatus(player);
    if (status === 'local') return !player.isRemote;
    return status !== 'remote' || Boolean(player.isRemote);
  });

export const playerAssignment = {
  ...baseAssignment,

  /**
   * The host shares links and moves turns: the device that plays the first player. Older app
   * versions could give that player away and left the game without a host; while nobody has taken
   * the seat, the device that created the game is still the host (#2463).
   */
  isHost(game: SeatedGame): boolean {
    const first = game.players[0];
    if (!first || this.isLocal(game, first.id)) return true;
    return playerSeatStatus(first) === 'invited' && looksCreatedHere(game);
  },

  isPlayerLocal(gameId: string, playerId: string, fallbackAllLocal = false): boolean {
    if (this.isTurnClaimedTemporarily(gameId, playerId)) {
      return true;
    }
    return baseAssignment.isPlayerLocal(gameId, playerId, fallbackAllLocal);
  },

  /**
   * Temporarily claims a remote player for the current turn on this device.
   */
  claimTurnTemporary(gameId: string, playerId: string): void {
    const temps = this.getTemporaryClaimedPlayerIds(gameId);
    if (!temps.includes(playerId)) {
      storage.setJson(`${STORAGE_PREFIXES.GUESSART_TEMP_LOCAL_PLAYERS}${gameId}`, [
        ...temps,
        playerId,
      ]);
    }
    this.addLocalPlayerId(gameId, playerId);
  },

  getTemporaryClaimedPlayerIds(gameId: string): string[] {
    return tempClaims(gameId);
  },

  isTurnClaimedTemporarily(gameId: string, playerId: string): boolean {
    return this.getTemporaryClaimedPlayerIds(gameId).includes(playerId);
  },

  /**
   * Releases a temporary turn claim, returning the player to remote status.
   */
  releaseTemporaryClaims(gameId: string, playerId?: string): void {
    const temps = this.getTemporaryClaimedPlayerIds(gameId);
    if (playerId) {
      if (temps.includes(playerId)) {
        this.removeLocalPlayerId(gameId, playerId);
        storage.setJson(
          `${STORAGE_PREFIXES.GUESSART_TEMP_LOCAL_PLAYERS}${gameId}`,
          temps.filter((id) => id !== playerId),
        );
        pushClient.unsubscribeFromGamePush(gameId, playerId).catch(() => {});
      }
    } else {
      for (const id of temps) {
        this.removeLocalPlayerId(gameId, id);
        pushClient.unsubscribeFromGamePush(gameId, id).catch(() => {});
      }
      storage.remove(`${STORAGE_PREFIXES.GUESSART_TEMP_LOCAL_PLAYERS}${gameId}`);
    }
  },
};
