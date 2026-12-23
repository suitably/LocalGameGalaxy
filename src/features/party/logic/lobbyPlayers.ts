/**
 * Who counts in the lobby: for the start of a game and for the open QR code [ID: LOGIC-PARTY-LOBBY-PLAYERS]
 */
import type { PartyPlayer } from '../../../modules/party';

/** Players who would get a seat now: neither watching nor away. */
export const seatedCount = (
  players: readonly PartyPlayer[],
  isAway: (playerId: string) => boolean,
): number => players.filter((p) => !p.spectator && !isAway(p.id)).length;

/**
 * Whether nobody else is in the room. A Stammtisch also lists absent members, so there only
 * those who are here count.
 */
export const isAloneInRoom = (
  players: readonly PartyPlayer[],
  stammtisch: { isStammtisch: boolean; othersHere: boolean },
): boolean => (stammtisch.isStammtisch ? !stammtisch.othersHere : players.length <= 1);
