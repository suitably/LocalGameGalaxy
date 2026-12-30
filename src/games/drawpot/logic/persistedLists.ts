/**
 * Keeps the usable entries of the stored lists [ID: DRAWPOT-PERSISTED-LISTS]
 *
 * Versions before #2352 stored a server's answer unchecked, and one entry the start page cannot
 * show broke the whole page.
 */
import type { HostedPot, PotHistory } from './localStore';
import type { PotParticipantId } from './participantId';
import { isRecord } from '../../../lib/utils/isRecord';
import { isDrawList, isTime } from './answers';

const isHostedPot = (p: unknown): p is HostedPot =>
  isRecord(p) &&
  typeof p.id === 'string' &&
  typeof p.adminKey === 'string' &&
  typeof p.title === 'string' &&
  isTime(p.createdAt) &&
  isTime(p.expiresAt);
const isPotHistory = (h: unknown): h is PotHistory =>
  isRecord(h) &&
  typeof h.potId === 'string' &&
  typeof h.title === 'string' &&
  (h.identityLabel === undefined || typeof h.identityLabel === 'string') &&
  isDrawList(h.draws);
const isParticipantEntry = (p: unknown): p is PotParticipantId =>
  isRecord(p) && typeof p.potId === 'string' && typeof p.id === 'string' && p.id !== '';

/** Keeps the pots the start page can show and open; non-arrays give `[]`. */
export const sanitizeHostedPots = (v: unknown): HostedPot[] =>
  Array.isArray(v) ? v.filter(isHostedPot) : [];

/** Keeps the entries whose title and draws can be shown; non-arrays give `[]`. */
export const sanitizePotHistory = (v: unknown): PotHistory[] =>
  Array.isArray(v) ? v.filter(isPotHistory) : [];

/** Keeps entries with the strings `potId` and `id`; non-arrays give `[]`. */
export const sanitizeParticipantIds = (v: unknown): PotParticipantId[] =>
  Array.isArray(v) ? v.filter(isParticipantEntry) : [];
