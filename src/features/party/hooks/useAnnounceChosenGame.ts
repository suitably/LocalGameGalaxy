/**
 * Host: tells the guests which game is chosen [ID: HOOK-PARTY-ANNOUNCE-CHOSEN-GAME] (#2675)
 *
 * Only an own change is announced, not every difference to the room: two open pages of the host
 * would answer each other without end.
 */
import { useEffect } from 'react';
import {
  universalPartyManager,
  withChosenGame,
  type PartyRoomState,
  type PendingLaunch,
} from '../../../modules/party';

function announce(roomId: string, game: PendingLaunch | null): void {
  const room = universalPartyManager.getRoomState();
  if (room?.roomId !== roomId || !universalPartyManager.isHost(roomId)) return;
  const next = withChosenGame(room, game, Date.now());
  if (next) universalPartyManager.publishPartyState(next);
}

export function useAnnounceChosenGame(
  roomId: string,
  room: PartyRoomState | null,
  amIHost: boolean,
  game: PendingLaunch | null,
): void {
  const { hostEpoch, status, statusAt } = room ?? {};
  useEffect(() => {
    if (amIHost) announce(roomId, game);
  }, [roomId, amIHost, game, hostEpoch, status, statusAt]);
  // The choice ends with the lobby page.
  useEffect(() => () => announce(roomId, null), [roomId]);
}
