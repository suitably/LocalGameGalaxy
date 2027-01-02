/**
 * What a guest in the lobby waits for [ID: LOGIC-PARTY-GUEST-STATUS] (#2675)
 */
import { partyEntry, partyMinPlayers } from '../../../lib/catalog/views';
import type { PendingLaunch } from '../../../modules/party';

export type GuestStatus =
  /** No host heard yet, or this device hears nobody at all. */
  | { kind: 'looking' }
  /** Nobody hosts here; `hostName`: of the host this room had, whose device is silent. */
  | { kind: 'noHost'; hostName?: string }
  | { kind: 'choosing' }
  /** `missing`: how many are here and how many the game needs, while that is too few. */
  | { kind: 'next'; game: PendingLaunch; missing: { here: number; min: number } | null };

interface Room {
  hostName?: string;
  /** The host of the room was heard a moment ago. */
  isHostHere: boolean;
  /** No host was heard for `HOST_AWAY_AFTER_MS`. */
  hostAway: boolean;
  /** This device reaches nobody: that says nothing about the host. */
  brokerDown: boolean;
  chosen: PendingLaunch | null;
  /** Players who would get a seat now. */
  seated: number;
}

export function guestStatus(room: Room): GuestStatus {
  const { hostName, isHostHere, hostAway, brokerDown, chosen, seated } = room;
  if (hostAway && !brokerDown) return { kind: 'noHost', hostName };
  // Without a broker the host may still be heard: another tab, a direct connection.
  if (hostAway || !isHostHere) return { kind: 'looking' };
  // A game that only a newer app of the host knows has no name here.
  if (!chosen || !(chosen.gameType === 'tabletop' || partyEntry(chosen.gameType)))
    return { kind: 'choosing' };
  const min = partyMinPlayers(chosen.gameType, chosen.gameId);
  return { kind: 'next', game: chosen, missing: seated < min ? { here: seated, min } : null };
}
