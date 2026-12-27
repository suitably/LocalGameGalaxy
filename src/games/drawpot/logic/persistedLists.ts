import type { HostedPot, PotHistory } from './localStore';
import type { PotParticipantId } from './participantId';
import { isRecord } from '../../../lib/utils/isRecord';

const isHostedPot = (p: unknown): p is HostedPot => isRecord(p) && typeof p.id === 'string';
const isPotHistory = (h: unknown): h is PotHistory => isRecord(h) && typeof h.potId === 'string';
const isParticipantEntry = (p: unknown): p is PotParticipantId =>
  isRecord(p) && typeof p.potId === 'string' && typeof p.id === 'string' && p.id !== '';

/** Keeps entries with the string `id` the loader filters and finds by; non-arrays give `[]`. */
export const sanitizeHostedPots = (v: unknown): HostedPot[] =>
  Array.isArray(v) ? v.filter(isHostedPot) : [];

/** Keeps entries with the string `potId`; non-arrays give `[]`. */
export const sanitizePotHistory = (v: unknown): PotHistory[] =>
  Array.isArray(v) ? v.filter(isPotHistory) : [];

/** Keeps entries with the strings `potId` and `id`; non-arrays give `[]`. */
export const sanitizeParticipantIds = (v: unknown): PotParticipantId[] =>
  Array.isArray(v) ? v.filter(isParticipantEntry) : [];
