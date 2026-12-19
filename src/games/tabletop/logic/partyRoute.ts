/**
 * URL of a running Spieltisch party room: TV for the host, a seat for players, read-only for
 * spectators [ID: LOGIC-TABLETOP-PARTY-ROUTE]
 */
import type { PartyRouteContext } from '../../../lib/catalog/partyTypes';

export function tabletopPartyRoute({
  roomId,
  isHost,
  seat,
  spectator,
  tabletopGameId,
}: PartyRouteContext): string {
  const base = `/games/tabletop?room=${roomId}&gameId=${tabletopGameId || 'standard-cards'}`;
  if (!isHost && spectator) return `${base}&role=spectator`;
  return isHost ? `${base}&role=tv` : `${base}&seat=${Math.max(0, seat)}`;
}
