/**
 * The states of a trusted host. A new pairing is pending until the user has compared the check
 * code; only a confirmed entry counts on the encrypted port.
 */

/** How long a pairing may wait for its confirmation. */
export const CONFIRM_WITHIN_MS = 10 * 60 * 1000;

export interface PendingPairing {
  /** The check code the user compares. */
  check: string;
  /** When the pairing lapses unconfirmed. */
  until: number;
}

export type EntryState = 'confirmed' | 'pending' | 'expired';

export function entryState(entry: { pending?: PendingPairing }, now: number): EntryState {
  if (!entry.pending) return 'confirmed';
  return entry.pending.until > now ? 'pending' : 'expired';
}

/** What a device list shows for one device: `none` needs pairing for the encrypted connection. */
export type LinkStatus = { state: 'confirmed' | 'none' } | { state: 'pending'; check: string };
