import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRouteActive } from '../../../context/routeActiveContext';
import { hostedRoomOf, universalPartyManager, useHostSeat } from '../../../modules/party';
import { usePartyRoomParam } from './usePartyRoomParam';
import { replaceOwnEntry } from '../../../lib/webBack';

/**
 * Host page: the party room Melodiq runs in, or `null` while it has none. Normally the route says
 * so; opened again from the hub the route does not, but the room this device hosts goes on.
 */
export function useHostRoom(): string | null {
  const fromRoute = usePartyRoomParam('room');
  return fromRoute ?? hostedRoomOf('melodiq');
}

/**
 * Whether another device hosts the room `code` that this page would serve; two devices must not
 * serve one code (#1241). Also without a room in the route: the own code is a room's code (#1268),
 * and that room may have been handed to another device. Then only the live room counts, so that
 * Melodiq from the hub still asks no party service (Q26).
 */
export function useHostedElsewhere(code: string): boolean {
  const room = useHostRoom();
  const [, setLiveRoom] = useState<string | null>(null);
  useEffect(() => universalPartyManager.onPartyUpdate((state) => setLiveRoom(state.roomId)), []);
  const isLive = universalPartyManager.getRoomState()?.roomId === code;
  return useHostSeat(room ?? (isLive ? code : null)) === 'other';
}

/** Puts the room back into the address when it is missing, so a reload keeps it. */
export function useRoomInRoute(): void {
  const navigate = useNavigate();
  const active = useRouteActive();
  const fromRoute = usePartyRoomParam('room');
  const room = useHostRoom();
  useEffect(() => {
    if (!active || fromRoute || !room) return;
    replaceOwnEntry(() => navigate(`/games/melodiq?room=${room}`, { replace: true }));
  }, [active, fromRoute, room, navigate]);
}
