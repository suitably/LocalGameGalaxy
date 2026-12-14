/**
 * What the host did with a phone's `queue.select_song` request, and the reply that tells the
 * phone [ID: LOGIC-MELODIQ-SONG-REQUEST-OUTCOME]. The host decides (it knows whether something is
 * playing); the phone shows the matching text only when `queue.select_result` arrives.
 */
import { can } from './permissions';

export type SongRequestRejection = 'not_allowed' | 'song_not_found';

export type SongRequestOutcome =
  | { status: 'started' }
  | { status: 'queued' }
  | { status: 'rejected'; reason: SongRequestRejection };

/** Host to the requesting phone (`to` = the request's `from`): what happened to `songId`. */
export interface SongRequestResultEvent {
  type: 'queue.select_result';
  /** Host id. */
  from: string;
  to: string;
  songId: string;
  outcome: SongRequestOutcome;
}

/** A playing song makes a non-forced request wait in the queue; otherwise the song starts. */
export const resolveForcePlay = (forcePlay: boolean, isPlayingActive: boolean): boolean =>
  forcePlay || !isPlayingActive;

/** `started` when the (resolved) request plays the song at once, else `queued`. */
export const outcomeOfPlay = (willPlay: boolean): SongRequestOutcome =>
  willPlay ? { status: 'started' } : { status: 'queued' };

/** The rejection of a request before anything is played or queued, or null when it goes on. */
export function rejectionOf(
  role: string | undefined,
  songFound: boolean,
): SongRequestOutcome | null {
  if (!can(role, 'request_song')) return { status: 'rejected', reason: 'not_allowed' };
  if (!songFound) return { status: 'rejected', reason: 'song_not_found' };
  return null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const nonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

/** Narrows an outcome from the wire, or null. */
export function parseOutcome(raw: unknown): SongRequestOutcome | null {
  if (!isRecord(raw)) return null;
  if (raw.status === 'started' || raw.status === 'queued') return { status: raw.status };
  if (raw.status === 'rejected') {
    if (raw.reason === 'not_allowed' || raw.reason === 'song_not_found') {
      return { status: 'rejected', reason: raw.reason };
    }
  }
  return null;
}

/** Narrows a received room event to a complete `queue.select_result`, or null. */
export function parseSongRequestResult(data: unknown): SongRequestResultEvent | null {
  if (!isRecord(data) || data.type !== 'queue.select_result') return null;
  const outcome = parseOutcome(data.outcome);
  if (!outcome || !nonEmptyString(data.to) || !nonEmptyString(data.songId)) return null;
  return {
    type: 'queue.select_result',
    from: typeof data.from === 'string' ? data.from : '',
    to: data.to,
    songId: data.songId,
    outcome,
  };
}
