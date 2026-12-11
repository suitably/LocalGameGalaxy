import type { MelodiqParticipant } from '../types';
import { isParticipating } from '../components/queueParticipantTypes';
import { toggleParticipant, type ToggleParticipantProfile } from './queueParticipantUtils';

/** A singer toggle a phone has requested but the host has not confirmed yet. */
export interface PendingSingerToggle {
  id: string;
  peerId?: string;
  /** True: the request adds the singer; false: it removes them. */
  wantIn: boolean;
  profile?: ToggleParticipantProfile;
  at: number;
}

/** How long a phone shows an unconfirmed toggle before a denied request reverts. */
export const PENDING_SINGER_TTL_MS = 3000;

const isIn = (participants: MelodiqParticipant[], id: string, peerId?: string): boolean =>
  isParticipating(participants, { id, name: '', peerId });

/** Singers as the phone shows them: the host's list with every unconfirmed toggle applied. */
export function applyPendingToggles(
  participants: MelodiqParticipant[],
  pending: readonly PendingSingerToggle[],
): MelodiqParticipant[] {
  return pending.reduce(
    (list, p) =>
      isIn(list, p.id, p.peerId) === p.wantIn ? list : toggleParticipant(list, p.id, p.profile),
    participants,
  );
}

/** Drops toggles the host's list already reflects and those older than the TTL. */
export function prunePending(
  participants: MelodiqParticipant[],
  pending: readonly PendingSingerToggle[],
  now: number,
  ttlMs: number = PENDING_SINGER_TTL_MS,
): PendingSingerToggle[] {
  const kept = pending.filter(
    (p) => now - p.at < ttlMs && isIn(participants, p.id, p.peerId) !== p.wantIn,
  );
  return kept.length === pending.length ? (pending as PendingSingerToggle[]) : kept;
}

/** Adds a toggle, replacing an older one for the same singer. */
export function addPending(
  pending: readonly PendingSingerToggle[],
  toggle: PendingSingerToggle,
): PendingSingerToggle[] {
  return [...pending.filter((p) => p.id !== toggle.id), toggle];
}
