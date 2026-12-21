import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { universalPartyManager, type PartyGameType } from '../logic/universalPartyManager';
import { buildInviteRoute } from '../logic/partyRoutes';

/**
 * Returns a callback that opens the party lobby (the room this device is in, or a new one)
 * with `game` preselected. Shared by `InvitePlayersButton` and the header menus of local games.
 */
export const useInvitePlayers = (game: PartyGameType, gameId?: string): (() => void) => {
  const navigate = useNavigate();
  return useCallback(
    () =>
      navigate(
        buildInviteRoute(game, { gameId, roomId: universalPartyManager.getRoomState()?.roomId }),
      ),
    [navigate, game, gameId],
  );
};
