/**
 * The id a participant has in one draw pot [ID: DRAWPOT-PARTICIPANT-ID]
 *
 * Whoever names a participant id gets that participant's draws, so it is a secret between this
 * device and the pot's server: one random id per pot and server (`DRAWPOT_PARTICIPANTS`). The
 * same pot id under another `?server=` is another pot, else a crafted link would collect the id.
 *
 * Until #2216 the app named the device id, which players of other games know. A device that drew
 * with it stays with it for that pot, so that it keeps its result and gets no second draw. Anybody
 * who knows the device id can draw under it too, so it is named only where an earlier draw of this
 * device is possible (#2234): its stored draws say so (also those of an app updated later), or the
 * pot is from before the change (`mayHoldOlderDraws`). Every other pot gets its own id at once.
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { storedDeviceId } from '../../../lib/deviceIdentity';
import { generateUUID } from '../../../lib/uuid';
import type { DrawPotPublicView } from './api';
import { findHistory } from './localStore';
import { sanitizeParticipantIds } from './persistedLists';

export interface PotParticipantId {
  potId: string;
  /** Companion server URL; missing = Cloudflare (cloud). */
  server?: string;
  id: string;
}

/** Newest first; an id that drops out loses its draws, so far more than a device's live pots. */
const MAX_IDS = 500;

/**
 * Expiry of the first pots that count as new: created on 2026-12-28, the day after the hosted app
 * got own ids, plus the 60 days a pot lives. From then on `mayHoldOlderDraws` can go.
 */
const NEW_POTS_EXPIRE_FROM = Date.UTC(2026, 11, 28 + 60);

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

/** The id this device is known to have in the pot: its own, else the one of its stored draws. */
export function participantIdFor(potId: string, server: string | undefined): string | undefined {
  const known = loadIds().find((p) => p.potId === potId && p.server === server);
  if (known) return known.id;
  const history = findHistory(potId);
  return history?.server === server ? history?.draws[0]?.participantId : undefined;
}

/**
 * Whether this device may have drawn with its device id without remembering it. Only the cloud is
 * believed: any other server could claim an old pot to be told the device id.
 */
export const mayHoldOlderDraws = (pot: DrawPotPublicView, server: string | undefined): boolean =>
  server === undefined && pot.expiresAt < NEW_POTS_EXPIRE_FROM;
