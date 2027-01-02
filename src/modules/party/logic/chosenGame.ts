/**
 * The game the host has chosen but not started yet [ID: LOGIC-PARTY-CHOSEN-GAME] (#2675)
 *
 * Pure. Part of the room state, so that the guests read what they wait for. It counts only for the
 * host that chose it and until the next start or end of a game: nobody has to take it back.
 */
import type { PendingLaunch } from './partyRoutes';
import type { PartyRoomState } from './universalPartyManager';

export interface ChosenGame extends PendingLaunch {
  /** `hostEpoch` and `statusAt` of the room when the host chose. */
  epoch?: number;
  statusAt?: number;
}

/** The chosen game of a room in the lobby, or null. Another device wrote it: checked by field. */
export function chosenGameOf(room: PartyRoomState | null): PendingLaunch | null {
  const chosen = room?.chosen;
  if (!room || !chosen || room.status !== 'lobby') return null;
  const { gameType, gameId, epoch, statusAt } = chosen;
  if (epoch !== room.hostEpoch || statusAt !== room.statusAt) return null;
  if (typeof gameType !== 'string') return null;
  return { gameType, gameId: typeof gameId === 'string' ? gameId : undefined };
}

/** The room after its host chose `game` (`null`: none), or null when that changes nothing. */
export function withChosenGame(
  room: PartyRoomState,
  game: PendingLaunch | null,
  now: number,
): PartyRoomState | null {
  const before = chosenGameOf(room);
  if (room.status !== 'lobby') return null;
  if (before?.gameType === game?.gameType && before?.gameId === game?.gameId) return null;
  const chosen = game
    ? {
        gameType: game.gameType,
        gameId: game.gameId,
        epoch: room.hostEpoch,
        statusAt: room.statusAt,
      }
    : undefined;
  return { ...room, chosen, updatedAt: now };
}
