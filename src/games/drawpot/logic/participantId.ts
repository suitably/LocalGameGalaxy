/**
 * The id a participant has in one draw pot [ID: DRAWPOT-PARTICIPANT-ID]
 *
 * Whoever names a participant id gets that participant's draws, so it is a secret between this
 * device and the pot's server: one random id per pot and server (`DRAWPOT_PARTICIPANTS`). The
 * same pot id under another `?server=` is another pot, else a crafted link would collect the id.
 *
 * Until #2216 the app named the device id, which players of other games know. A device that drew
 * with it stays with it for that pot, so that it keeps its result and gets no second draw: a pot
 * without an own id is asked with the device id, and gets its own once the server knows no draws
 * under that one. The question can go when all pots drawn from before have expired (60 days).
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { storedDeviceId } from '../../../lib/deviceIdentity';
import { generateUUID } from '../../../lib/uuid';
import { sanitizeParticipantIds } from './persistedLists';

export interface PotParticipantId {
  potId: string;
  /** Companion server URL; missing = Cloudflare (cloud). */
  server?: string;
  id: string;
}

/** Newest first; an id that drops out loses its draws, so far more than a device's live pots. */
const MAX_IDS = 500;

const loadIds = (): PotParticipantId[] =>
  sanitizeParticipantIds(storage.getJson<unknown>(STORAGE_KEYS.DRAWPOT_PARTICIPANTS, []));

/**
 * This device's own id for the pot, created and stored on the first call. When the storage is too
 * full to keep it, the pot stays with the stored device id: an id lost with the next reload would
 * take the result with it and allow a second draw.
 */
export function ownParticipantId(potId: string, server: string | undefined): string {
  const all = loadIds();
  const known = all.find((p) => p.potId === potId && p.server === server);
  if (known) return known.id;
  const id = generateUUID();
  const next = [{ potId, server, id }, ...all].slice(0, MAX_IDS);
  const kept = storage.setJson(STORAGE_KEYS.DRAWPOT_PARTICIPANTS, next);
  const deviceId = storedDeviceId();
  if (kept || !deviceId) return id;
  // drops the copy in memory; what the storage held before still fits
  if (all.length > 0) storage.setJson(STORAGE_KEYS.DRAWPOT_PARTICIPANTS, all);
  else storage.remove(STORAGE_KEYS.DRAWPOT_PARTICIPANTS);
  return deviceId;
}

/** The id to name to the pot's server now: the pot's own, else the device id if there is one. */
export function participantIdFor(potId: string, server: string | undefined): string {
  const known = loadIds().find((p) => p.potId === potId && p.server === server);
  return known?.id ?? (storedDeviceId() || ownParticipantId(potId, server));
}
