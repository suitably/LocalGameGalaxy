/**
 * Tabletop Real-Time Sync Protocol [ID: GAME-TABLETOP-SYNC-PROTOCOL]
 *
 * Host-authoritative: other devices send their actions as `INTENT`, the host applies them and
 * broadcasts the resulting `STATE_DELTA` with a sequence number. A device that misses a
 * sequence number (or just joined) asks for a `STATE_SNAPSHOT`.
 */
import type { TabletopGameDefinition } from './types';
import type { TabletopAction } from './tabletopReducer';
import type { GameDelta } from './stateDelta';
import type { SealedSecrets } from './privateHandChannel';
import { authorizeSeatIntent, type IntentSender } from './intentAuthorization';

export type TabletopSyncAction =
  /**
   * `seat` + `publicKey` let the host seal that seat's private hand for this device. `playerId`
   * is the sender's party player id; the host decides from its own roster whether it may play.
   */
  | {
      type: 'REQUEST_SNAPSHOT';
      seat?: number;
      publicKey?: JsonWebKey;
      spectator?: boolean;
      playerId?: string;
    }
  /** `keyedSeats`: seats the host can seal for; a seat device missing there sends its key again. */
  | {
      type: 'STATE_SNAPSHOT';
      state: TabletopGameDefinition;
      seq: number;
      hostKey?: JsonWebKey;
      sealed?: SealedSecrets;
      keyedSeats?: number[];
    }
  | { type: 'STATE_DELTA'; delta: GameDelta; seq: number; sealed?: SealedSecrets }
  /** `spectator` is the sender's own claim; it can only make the sender read-only, never a player. */
  /** `seat` is the sender's claim; the seat it joined with (`REQUEST_SNAPSHOT`) wins on the host. */
  | {
      type: 'INTENT';
      action: TabletopAction;
      spectator?: boolean;
      playerId?: string;
      seat?: number;
    }
  | { type: 'FLICK_CARD_TO_TABLE'; cardId: string; targetHolderId: string; senderSeat?: number }
  | { type: 'RETURN_TO_LOBBY' };

export interface TabletopSyncEnvelope {
  type: 'TABLETOP_SYNC';
  roomId: string;
  senderId: string;
  action: TabletopSyncAction;
  timestamp: number;
}

/** True for a tabletop envelope; guards what arrives over the room's WebRTC star. */
export const isTabletopSyncEnvelope = (msg: unknown): msg is TabletopSyncEnvelope =>
  typeof msg === 'object' &&
  msg !== null &&
  (msg as { type?: unknown }).type === 'TABLETOP_SYNC' &&
  typeof (msg as { senderId?: unknown }).senderId === 'string' &&
  typeof (msg as { action?: unknown }).action === 'object';

/** Actions that stay on the device: loading, remote state and the card-flight animation. */
const LOCAL_ONLY_ACTIONS = new Set<TabletopAction['type']>([
  'LOAD_GAME',
  'APPLY_REMOTE_DELTA',
  'ANIMATE_CARD_TO_TABLE',
  'FINISH_ANIMATION',
]);

/** Whether a non-host device must send this action to the host. */
export const isSyncedIntent = (action: TabletopAction): boolean =>
  !LOCAL_ONLY_ACTIONS.has(action.type);

/**
 * Whether the host applies an intent. Spectators are read-only: every synced intent (move, flip,
 * draw, shuffle, roll, edit …) is rejected, only device-local actions pass (and are never sent).
 * Intents carrying a blanked hidden-zone copy are rejected too. Players stay within their seat
 * (`authorizeSeatIntent`: no editor actions, no other seat's hand or zone, #685).
 */
export const acceptIntent = (
  action: TabletopAction,
  sender: IntentSender,
  game: Pick<TabletopGameDefinition, 'table' | 'widgets' | 'hiddenZones' | 'lockedHandRequests'>,
): boolean =>
  isSyncedIntent(action) &&
  !sender.spectator &&
  !containsRedactedWidget(action) &&
  authorizeSeatIntent(action, sender, game);

/**
 * Whether an action carries a widget copy blanked for a hidden zone (#551), e.g. a duplicate or an
 * undo replayed on a device that only knows the blank copy. The host rejects such intents, so a
 * hidden card never loses its real face.
 */
export function containsRedactedWidget(value: unknown, depth = 0): boolean {
  if (depth > 6 || value === null || typeof value !== 'object') return false;
  if ((value as { redacted?: unknown }).redacted === true) return true;
  const children = Array.isArray(value) ? value : Object.values(value);
  return children.some((child) => containsRedactedWidget(child, depth + 1));
}

/** A party member as the host's roster knows it. */
export interface RosterEntry {
  id: string;
  spectator?: boolean;
}

/** What a device told the host when it asked for the table (`REQUEST_SNAPSHOT`). */
export interface JoinedDevice {
  seat?: number;
  playerId?: string;
}

/**
 * Whether the host treats a sender as a spectator. With a party roster for the room, only a listed
 * member without the spectator role may play, so a client cannot opt out by leaving the flag off.
 * Without a roster (no party), the sender's own claim decides.
 */
export function senderIsSpectator(sender: {
  claimed: boolean;
  playerId?: string;
  roster: RosterEntry[] | null;
}): boolean {
  if (sender.claimed) return true;
  if (!sender.roster || sender.roster.length === 0) return false;
  const member = sender.roster.find((p) => p.id === sender.playerId);
  return !member || Boolean(member.spectator);
}

/**
 * Seat the host attributes to a sender: the one it joined with, else the one it claims, else none.
 * Both are unauthenticated URL params of the phone (residual risk, `tabletop-engine.md`).
 */
export const resolveSenderSeat = (
  joined: number | undefined,
  claimed: number | undefined,
): number | null =>
  typeof joined === 'number' ? joined : typeof claimed === 'number' ? claimed : null;

/** The host whose snapshot a device applied last, and that snapshot's sequence number. */
export interface AppliedHost {
  host: string;
  seq: number;
}

/**
 * How a device handles a delta: apply it, or ask for a snapshot because one was missed. A delta
 * from a host this device has no snapshot of (it opened before the host, or the host page was
 * reloaded and restarted its sequence and keys) also asks for one (#924).
 */
export function classifyDelta(
  last: AppliedHost | null,
  seq: number,
  from: string,
): 'apply' | 'ignore' | 'resync' {
  if (last === null || last.host !== from) return 'resync';
  if (seq <= last.seq) return 'ignore'; // duplicate or late
  return seq === last.seq + 1 ? 'apply' : 'resync';
}

/**
 * Whether a seat device must send its key again: the host can seal for some seats but not for
 * this one (it restarted and lost the keys, #924). Older hosts send no `keyedSeats`.
 */
export const seatKeyMissing = (
  seat: number | null,
  snapshot: Pick<Extract<TabletopSyncAction, { type: 'STATE_SNAPSHOT' }>, 'hostKey' | 'keyedSeats'>,
): boolean =>
  seat !== null &&
  snapshot.hostKey !== undefined &&
  snapshot.keyedSeats !== undefined &&
  !snapshot.keyedSeats.includes(seat);
