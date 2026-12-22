import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { getRoomKey } from '../../sync/roomKeys';
import { universalPartyManager, type PartyRoomState } from './universalPartyManager';

/** True when `code` is a party-lobby room known to this browser (live or stored). */
export function isPartyRoomCode(code: string | null | undefined): boolean {
  if (!code) return false;
  if (universalPartyManager.getRoomState()?.roomId === code) return true;
  return Boolean(
    storage.getJson<PartyRoomState | null>(`${STORAGE_PREFIXES.PARTY_STATE}${code}`, null),
  );
}

/**
 * True when phones can join `code` through the lobby. The room key lives for the session, the stored
 * room longer: after the host's tab or app was closed, a lobby link leads into a room nobody can
 * read, so phones need the game's own link then (#1267).
 */
export function canInviteToRoom(code: string | null | undefined): boolean {
  return isPartyRoomCode(code) && getRoomKey(code) !== null;
}
