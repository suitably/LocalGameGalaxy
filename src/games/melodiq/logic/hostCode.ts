/**
 * The code phones find this host under [ID: LOGIC-MELODIQ-HOST-CODE] (#1268)
 *
 * One code per device: the one of its party room. Melodiq opened from the hub uses it before the
 * room is open, so opening the room ("Connect phones") changes nothing for connected phones.
 * Until 2026-12 Melodiq had a code of its own (`melodiq_party_id`). It is only read here: links
 * with it are forwarded to the code in use (`lib/webrtc/hostForwarding.ts`).
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { universalPartyManager } from '../../../modules/party';

const legacyCode = (): string => storage.get(STORAGE_KEYS.MELODIQ_PARTY_ID) ?? '';

/** This device's code. A device that never had a party room keeps its old Melodiq code. */
export function ownHostCode(): string {
  const legacy = legacyCode();
  if (legacy && !storage.get(STORAGE_KEYS.HOST_ROOM_CODE)) {
    return universalPartyManager.setHostRoomCode(legacy);
  }
  return universalPartyManager.getSavedHostRoomCode();
}

/** Codes of this device other than `code` that phones may still have. */
export const formerHostCodes = (code: string, own: string): string[] =>
  [...new Set([own, legacyCode()])].filter((former) => former !== '' && former !== code);
