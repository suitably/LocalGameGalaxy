/**
 * A sealed game kept across a reload of its host's page [ID: MODULE-PARTY-SEALED-KEEP]
 *
 * Opt-in per game. The state holds the secrets, so it stays in the host's own session storage
 * (this tab only) and counts only for the game run it was saved in: a new launch starts afresh.
 */
import { STORAGE_PREFIXES, sessionStorageSafe, storage } from '../../../lib/storage';
import type { PartyRoomState } from './universalPartyManager';

interface Kept<S> {
  channel: string;
  run: number;
  state: S;
}

const keyOf = (channel: string) => `${STORAGE_PREFIXES.SEALED_GAME}${channel}`;

/** Which launch of a game the room is in (`statusAt`), as this device last heard it. */
const runOf = (roomId: string): number =>
  storage.getJson<PartyRoomState | null>(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, null)
    ?.statusAt ?? 0;

export function keepSealedGame<S>(roomId: string, channel: string, state: S): void {
  const kept: Kept<S> = { channel, run: runOf(roomId), state };
  sessionStorageSafe.set(keyOf(channel), JSON.stringify(kept));
}

export function keptSealedGame<S>(roomId: string, channel: string): S | null {
  try {
    const kept = JSON.parse(sessionStorageSafe.get(keyOf(channel), 'null')) as Kept<S> | null;
    return kept && kept.channel === channel && kept.run === runOf(roomId) ? kept.state : null;
  } catch {
    return null;
  }
}
