/**
 * Opens this device's party room for a game that already runs [ID: LOGIC-PARTY-OPEN-ROOM] (#1268)
 *
 * For a game opened from the hub that lets others in later: the host stays in the game, and who
 * comes through the lobby follows into it.
 */
import { getRoomKey } from '../../sync/roomKeys';
import { getOrCreatePlayerName } from './playerName';
import { universalPartyManager, type PartyGameType } from './universalPartyManager';

/**
 * Makes sure others can join `roomId` (default: the room this device hosts now, else its own code)
 * and that `game` runs there. A room whose key went with the last session gets a new one. Returns
 * the room code. A room another device hosts is left as it is.
 */
export function openRoomForGame(game: PartyGameType, roomId?: string | null): string {
  const live = universalPartyManager.getRoomState();
  const hostsLive = live !== null && live.hostId === universalPartyManager.getMyPlayerId();
  if (roomId && live?.roomId === roomId && live.hostId && !hostsLive) return roomId;

  const code = roomId ?? (hostsLive ? live.roomId : universalPartyManager.getSavedHostRoomCode());
  if (!hostsLive || live.roomId !== code || !getRoomKey(code)) {
    universalPartyManager.createParty(getOrCreatePlayerName(), code);
  }
  const state = universalPartyManager.getRoomState();
  if (state?.status !== 'in_game' || state.activeGame !== game) {
    universalPartyManager.launchGame(code, game);
  }
  return code;
}

/** The live room this device hosts while `game` runs in it, else `null`. */
export function hostedRoomOf(game: PartyGameType): string | null {
  const live = universalPartyManager.getRoomState();
  return live?.status === 'in_game' &&
    live.activeGame === game &&
    live.hostId === universalPartyManager.getMyPlayerId()
    ? live.roomId
    : null;
}
