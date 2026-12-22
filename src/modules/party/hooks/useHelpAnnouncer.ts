/**
 * Tells the helped device that someone played for them [ID: HOOK-PARTY-HELP-ANNOUNCE]
 */
import { useCallback } from 'react';
import { useRoomEvents } from '../../room-game';
import { HELP_GAME_KEY, type HelpEvent } from '../logic/partyHelp';

/** `announce(playerId)` before an action done for them; `PartyHelpNotice` shows it there. */
export function useHelpAnnouncer(roomId: string, myId: string): (playerId: string) => void {
  const { send } = useRoomEvents<HelpEvent>({ gameKey: HELP_GAME_KEY, roomId, onEvent: () => {} });
  return useCallback(
    (playerId: string) => {
      if (playerId !== myId) send({ type: 'helped', by: myId, for: playerId, at: Date.now() });
    },
    [send, myId],
  );
}
