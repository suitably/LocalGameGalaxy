import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { universalPartyManager } from '../../../modules/party';

/**
 * The ways out of the stage. `backToParty` takes the whole room back to its lobby (undefined
 * without a room). `leaveStage` goes there, or to the home page without a room: a fixed target,
 * because the stage may be the first page of the browser history (opened through a link, #1666).
 */
export function useLeaveStage(roomId: string | null | undefined) {
  const navigate = useNavigate();
  const backToParty = useMemo(
    () =>
      roomId
        ? () => {
            universalPartyManager.returnToLobby(roomId);
            navigate(`/party?room=${roomId}`);
          }
        : undefined,
    [roomId, navigate],
  );
  const leaveStage = useCallback(() => {
    if (backToParty) backToParty();
    else navigate('/');
  }, [backToParty, navigate]);
  return { backToParty, leaveStage };
}
