/**
 * The song queue as host-run room state [ID: GAME-MELODIQ-QUEUE-ROOM]
 *
 * The host's `useQueue` stays the source of truth and mirrors `{ queue, nowPlaying }` into a
 * `useRoomReducer` room (`melodiq-queue`) with one action, `HOST_QUEUE`; phones render that state
 * (late joiners get it through the room's hello/state handshake). Phones change the queue only by
 * request events on the Melodiq room events channel; the host checks each one against the role of
 * the transport-stamped `from` and calls the matching `useQueue` function. Singers of an entry
 * are changed by the `participants.*` requests of `songParticipants.ts`.
 */
import type { SongMeta } from '../db';
import type { QueueItem } from '../hooks/queueContext';
import type { ToggleParticipantProfile } from './queueParticipantUtils';
import { can } from './permissions';
import {
  rejectionOf,
  type SongRequestOutcome,
  type SongRequestResultEvent,
} from './songRequestOutcome';
import { moveEntryById } from './queueOps';
import { songForPhone } from './phoneCover';
import { isHostSender } from '../../../modules/room-game';

/** Room game key of the queue state channel (`melodiq-queue_<roomId>`). */
export const QUEUE_ROOM_GAME_KEY = 'melodiq-queue';

export interface QueueRoomState {
  queue: QueueItem[];
  nowPlaying: SongMeta | null;
  /** When the host sent it; dates the copy a phone keeps for a host change (#1241). */
  at?: number;
  /** Set on a copy that was taken over in part: what is left waits for its songs. */
  taken?: boolean;
}

/** The host mirrors its queue into the room; nothing else changes the room state. */
export interface HostQueueAction {
  type: 'HOST_QUEUE';
  queue: QueueItem[];
  nowPlaying: SongMeta | null;
  at?: number;
}

export type QueueRoomAction = HostQueueAction;

export const INITIAL_QUEUE_ROOM: QueueRoomState = { queue: [], nowPlaying: null };

export function queueRoomReducer(state: QueueRoomState, action: QueueRoomAction): QueueRoomState {
  if (action.type === 'HOST_QUEUE') {
    const { queue, nowPlaying, at } = action;
    return at === undefined ? { queue, nowPlaying } : { queue, nowPlaying, at };
  }
  return state;
}

/**
 * The `HOST_QUEUE` action as phones get it: every song with a cover a phone can display
 * (`songForPhone`, #1025), never the host's `blob:` URLs.
 */
export function hostQueueActionForPhones(
  queue: readonly QueueItem[],
  nowPlaying: SongMeta | null,
  at?: number,
): HostQueueAction {
  return {
    type: 'HOST_QUEUE',
    at,
    queue: queue.map((item) => ({ ...item, song: songForPhone(item.song) })),
    nowPlaying: nowPlaying ? songForPhone(nowPlaying) : null,
  };
}

/** `authorize` for the queue room: only the host's own id may mirror the queue. */
export const queueRoomAllows =
  (hostId: string) =>
  (_state: QueueRoomState, action: QueueRoomAction, from: string): boolean =>
    action.type === 'HOST_QUEUE' && hostId !== '' && isHostSender(hostId, from);

/** Phone to host requests; `from` is stamped by the host transport (the phone's device id). */
export type QueueRequest =
  | { type: 'queue.add'; from: string; songId: string }
  | { type: 'queue.add_next'; from: string; songId: string }
  | { type: 'queue.remove'; from: string; itemId: string }
  | { type: 'queue.move'; from: string; itemId: string; toIndex: number }
  | { type: 'queue.clear'; from: string }
  | { type: 'queue.select_song'; from: string; songId: string; forcePlay: boolean };

/** A request without the sender, as the phone builds it (`from` is added on send). */
type WithoutFrom<R> = R extends unknown ? Omit<R, 'from'> : never;
export type QueueRequestPayload = WithoutFrom<QueueRequest>;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
export const nonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;
export const isIndex = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0;

export function parseProfile(raw: unknown): ToggleParticipantProfile | undefined {
  if (!isRecord(raw)) return undefined;
  const profile: ToggleParticipantProfile = {};
  if (typeof raw.name === 'string') profile.name = raw.name;
  if (typeof raw.hue === 'number' && Number.isFinite(raw.hue)) profile.hue = raw.hue;
  if (typeof raw.isRemote === 'boolean') profile.isRemote = raw.isRemote;
  if (typeof raw.peerId === 'string') profile.peerId = raw.peerId;
  return profile;
}

/** Narrows a received room event to a valid queue request, or null. */
export function parseQueueRequest(data: unknown): QueueRequest | null {
  if (!isRecord(data) || !nonEmptyString(data.from)) return null;
  const from = data.from;
  switch (data.type) {
    case 'queue.add':
    case 'queue.add_next':
      return nonEmptyString(data.songId) ? { type: data.type, from, songId: data.songId } : null;
    case 'queue.remove':
      return nonEmptyString(data.itemId) ? { type: data.type, from, itemId: data.itemId } : null;
    case 'queue.move':
      return nonEmptyString(data.itemId) && isIndex(data.toIndex)
        ? { type: data.type, from, itemId: data.itemId, toIndex: data.toIndex }
        : null;
    case 'queue.clear':
      return { type: data.type, from };
    case 'queue.select_song':
      return nonEmptyString(data.songId)
        ? { type: data.type, from, songId: data.songId, forcePlay: data.forcePlay === true }
        : null;
    default:
      return null;
  }
}

type Role = string | undefined;

/** Admins and queue managers reorder and clear the queue (also decides the phone's controls). */
export const canManageQueue = (role: Role): boolean => can(role, 'manage_queue');

/** Everyone but guests may add or select songs. */
export const canRequestSong = (role: Role): boolean => can(role, 'request_song');

/** Putting a song at the queue front adds a song and reorders the queue: needs both rights. */
export const canQueueNext = (role: Role): boolean => canRequestSong(role) && canManageQueue(role);

/** Admins and queue managers may start a song at once instead of queueing it. */
export const canForcePlay = (role: Role): boolean => can(role, 'force_play');

/** Managers edit every entry; contributors only the ones they added. */
export function canEditQueueItem(role: Role, item: QueueItem | undefined, from: string): boolean {
  if (can(role, 'manage_queue')) return true;
  return role === 'queue_contributor' && item?.requesterId === from;
}

/** The phone the request came from, as the host's WebRTC manager knows it. */
export interface QueuePeer {
  peerId: string;
  name: string;
  hue?: number;
}

/** A song selection forwarded to the host's playback (`callRemoteSelectSong`). */
export interface RemoteSongSelection {
  songId: string;
  forcePlay: boolean;
  requester: string;
  requesterId: string;
  /** Called once with what the host did (`started` or `queued`); relayed to the phone. */
  onOutcome?: (outcome: SongRequestOutcome) => void;
}

export interface QueueHostDeps {
  /** Role of a device id (`getRoleForDevice`); called with the transport-stamped `from` only. */
  getRole: (deviceId: string) => Role;
  /** The connected phone with this device id; requests from unknown senders are ignored. */
  getPeer: (deviceId: string) => QueuePeer | undefined;
  getQueue: () => QueueItem[];
  findSong: (songId: string) => SongMeta | undefined;
  addToQueue: (song: SongMeta, requester: string, requesterId: string) => void;
  /** Like `addToQueue`, but the entry goes to the front. */
  addNext: (song: SongMeta, requester: string, requesterId: string) => void;
  removeFromQueue: (itemId: string) => void;
  moveItem: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  selectSong: (selection: RemoteSongSelection) => void;
  onDenied?: (request: QueueRequest, role: Role) => void;
  /** The host's id, the `from` of replies. */
  selfId?: string;
  /** Sends a `queue.select_result` to the requesting phone. */
  reply?: (event: SongRequestResultEvent) => void;
}

/**
 * Host handler for one room event: ignores everything but a valid queue request from a connected
 * phone, checks the sender's role (and entry ownership) and calls the matching queue function.
 */
export function handleQueueEvent(event: unknown, deps: QueueHostDeps): void {
  const req = parseQueueRequest(event);
  if (!req) return;
  const peer = deps.getPeer(req.from);
  if (!peer) return;
  const role = deps.getRole(req.from);
  const itemOf = (itemId: string) => deps.getQueue().find((item) => item.id === itemId);
  const deny = () => deps.onDenied?.(req, role);

  switch (req.type) {
    case 'queue.add': {
      const song = deps.findSong(req.songId);
      if (!song) return;
      if (!canRequestSong(role)) return deny();
      return deps.addToQueue(song, peer.name, req.from);
    }
    case 'queue.add_next': {
      const song = deps.findSong(req.songId);
      if (!song) return;
      if (!canQueueNext(role)) return deny();
      return deps.addNext(song, peer.name, req.from);
    }
    case 'queue.select_song': {
      const answer = (outcome: SongRequestOutcome) =>
        deps.reply?.({
          type: 'queue.select_result',
          from: deps.selfId ?? '',
          to: req.from,
          songId: req.songId,
          outcome,
        });
      const rejected = rejectionOf(role, deps.findSong(req.songId) !== undefined);
      if (rejected) {
        if (rejected.status === 'rejected' && rejected.reason === 'not_allowed') deny();
        return answer(rejected);
      }
      return deps.selectSong({
        songId: req.songId,
        forcePlay: canForcePlay(role) && req.forcePlay,
        requester: peer.name,
        requesterId: req.from,
        onOutcome: answer,
      });
    }
    case 'queue.remove':
      if (!canEditQueueItem(role, itemOf(req.itemId), req.from)) return deny();
      return deps.removeFromQueue(req.itemId);
    case 'queue.move': {
      if (!canManageQueue(role)) return deny();
      const queue = deps.getQueue();
      if (moveEntryById(queue, req.itemId, req.toIndex) === queue) return;
      return deps.moveItem(
        queue.findIndex((item) => item.id === req.itemId),
        req.toIndex,
      );
    }
    case 'queue.clear':
      if (!canManageQueue(role)) return deny();
      return deps.clearQueue();
  }
}
