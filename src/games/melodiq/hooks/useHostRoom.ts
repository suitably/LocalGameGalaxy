import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRouteActive } from '../../../context/routeActiveContext';
import { hostedRoomOf } from '../../../modules/party';
import { usePartyRoomParam } from './usePartyRoomParam';

/**
 * Host page: the party room Melodiq runs in, or `null` while it has none. Normally the route says
 * so; opened again from the hub the route does not, but the room this device hosts goes on.
 */
export function useHostRoom(): string | null {
  const fromRoute = usePartyRoomParam('room');
  return fromRoute ?? hostedRoomOf('melodiq');
}

/** Puts the room back into the address when it is missing, so a reload keeps it. */
export function useRoomInRoute(): void {
  const navigate = useNavigate();
  const active = useRouteActive();
  const fromRoute = usePartyRoomParam('room');
  const room = useHostRoom();
  useEffect(() => {
    if (active && !fromRoute && room) navigate(`/games/melodiq?room=${room}`, { replace: true });
  }, [active, fromRoute, room, navigate]);
}
