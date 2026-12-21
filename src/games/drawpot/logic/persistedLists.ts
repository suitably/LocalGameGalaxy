import type { HostedPot, PotHistory } from './localStore';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isHostedPot = (p: unknown): p is HostedPot => isRecord(p) && typeof p.id === 'string';
const isPotHistory = (h: unknown): h is PotHistory => isRecord(h) && typeof h.potId === 'string';

/** Keeps entries with the string `id` the loader filters and finds by; non-arrays give `[]`. */
export const sanitizeHostedPots = (v: unknown): HostedPot[] =>
  Array.isArray(v) ? v.filter(isHostedPot) : [];

/** Keeps entries with the string `potId`; non-arrays give `[]`. */
export const sanitizePotHistory = (v: unknown): PotHistory[] =>
  Array.isArray(v) ? v.filter(isPotHistory) : [];
