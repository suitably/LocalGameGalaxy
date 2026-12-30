/**
 * What this device remembers about draw pots [ID: DRAWPOT-LOCAL-STORE]
 *
 * - `DRAWPOT_HOSTED`: pots created here, with their admin keys (newest first).
 * - `DRAWPOT_HISTORY`: per pot the draws this device made, as the server last reported them, so
 *   the result shows again on every visit, even offline or after the pot expired. An entry
 *   without draws means the host has reset the pot since this device drew (`isResetByHost`).
 *   The same pot id on another server is another pot, else a crafted link would replace the
 *   result (#2337).
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { sanitizeHostedPots, sanitizePotHistory } from './persistedLists';
import type { DrawPotMode, DrawRecord } from './api';

export interface HostedPot {
  id: string;
  /** Companion server URL; missing = Cloudflare (cloud). */
  server?: string;
  adminKey: string;
  title: string;
  mode: DrawPotMode;
  createdAt: number;
  expiresAt: number;
}

export interface PotHistory {
  potId: string;
  /** Companion server URL; missing = Cloudflare (cloud). */
  server?: string;
  title: string;
  mode: DrawPotMode;
  /** Secret santa: the name this device claimed. */
  identityLabel?: string;
  draws: DrawRecord[];
  lastSeen: number;
}

const MAX_HOSTED = 50;
const MAX_HISTORY = 100;

export const loadHosted = (): HostedPot[] =>
  sanitizeHostedPots(storage.getJson<unknown>(STORAGE_KEYS.DRAWPOT_HOSTED, []));

export function saveHosted(pot: HostedPot): HostedPot[] {
  const next = [pot, ...loadHosted().filter((p) => p.id !== pot.id)].slice(0, MAX_HOSTED);
  storage.setJson(STORAGE_KEYS.DRAWPOT_HOSTED, next);
  return next;
}

export function removeHosted(potId: string): HostedPot[] {
  const next = loadHosted().filter((p) => p.id !== potId);
  storage.setJson(STORAGE_KEYS.DRAWPOT_HOSTED, next);
  return next;
}

export const findHosted = (potId: string): HostedPot | undefined =>
  loadHosted().find((p) => p.id === potId);

export const loadHistory = (): PotHistory[] =>
  sanitizePotHistory(storage.getJson<unknown>(STORAGE_KEYS.DRAWPOT_HISTORY, []));

const isOfPot =
  (potId: string, server: string | undefined) =>
  (h: PotHistory): boolean =>
    h.potId === potId && h.server === server;

export const findHistory = (potId: string, server: string | undefined): PotHistory | undefined =>
  loadHistory().find(isOfPot(potId, server));

/** This device drew, then the host reset the pot, and this device has not drawn again. */
export const isResetByHost = (h: PotHistory): boolean => h.draws.length === 0;

/**
 * Stores what the server reports for this device. Its list of draws replaces the stored one:
 * draws it no longer knows were discarded by a reset. A pot this device never drew from is not
 * stored.
 */
export function saveHistory(
  entry: Omit<PotHistory, 'lastSeen'>,
  now = Date.now(),
): PotHistory | undefined {
  const all = loadHistory();
  const isSame = isOfPot(entry.potId, entry.server);
  if (!all.some(isSame) && entry.draws.length === 0) return undefined;
  const saved: PotHistory = { ...entry, lastSeen: now };
  const next = [saved, ...all.filter((h) => !isSame(h))].slice(0, MAX_HISTORY);
  storage.setJson(STORAGE_KEYS.DRAWPOT_HISTORY, next);
  return saved;
}

export function removeHistory(potId: string, server: string | undefined): PotHistory[] {
  const isRemoved = isOfPot(potId, server);
  const next = loadHistory().filter((h) => !isRemoved(h));
  storage.setJson(STORAGE_KEYS.DRAWPOT_HISTORY, next);
  return next;
}
