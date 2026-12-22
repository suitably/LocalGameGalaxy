/**
 * Taking the song queue over after a party host change [ID: LOGIC-MELODIQ-QUEUE-CARRY] (#1241)
 *
 * A phone holds a copy of the host's queue (`melodiq-queue` room state). When that device hosts
 * Melodiq itself, the copy is matched against its own library: files, playback position and
 * scores stay on the old host.
 */
import type { SongMeta } from '../db';
import type { QueueItem } from '../hooks/queueContext';
import { isQueueEntry } from './persistedState';
import type { QueueRoomState } from './queueRoom';

/** Snapshot tag of the phone's copy; not tied to a launch, the new host starts Melodiq anew. */
export const QUEUE_CARRY_TAG = 'queue-carry';

/** An older copy belongs to an earlier evening and is not offered. */
export const QUEUE_CARRY_MAX_AGE_MS = 12 * 60 * 60 * 1000;

const isSong = (v: unknown): v is SongMeta => {
  const s = v as Partial<SongMeta> | null | undefined;
  return typeof s?.id === 'string' && typeof s.title === 'string' && typeof s.artist === 'string';
};

/** The songs of the copy in playing order, the one that played first; empty if none or too old. */
export function carriedQueue(
  copy: Partial<QueueRoomState> | null | undefined,
  now: number,
): QueueItem[] {
  if (!copy || typeof copy.at !== 'number' || now - copy.at > QUEUE_CARRY_MAX_AGE_MS) return [];
  const queue = Array.isArray(copy.queue) ? copy.queue.filter(isQueueEntry) : [];
  const playing: QueueItem[] = isSong(copy.nowPlaying)
    ? [
        {
          id: `carried-${copy.at}`,
          song: copy.nowPlaying,
          addedAt: copy.at,
          requester: copy.nowPlaying.requester,
          requesterId: copy.nowPlaying.requesterId,
        },
      ]
    : [];
  return [...playing, ...queue].filter((item) => isSong(item.song));
}

const nameKey = (s: SongMeta) =>
  `${s.artist.trim().toLocaleLowerCase()}\n${s.title.trim().toLocaleLowerCase()}`;

/** The same song in this library: by id, else by USDB number, else by artist and title. */
function findInLibrary(song: SongMeta, library: readonly SongMeta[]): SongMeta | undefined {
  return (
    library.find((s) => s.id === song.id) ??
    (song.usdbId ? library.find((s) => s.usdbId === song.usdbId) : undefined) ??
    library.find((s) => nameKey(s) === nameKey(song))
  );
}

/** The entries this device can play, with its own songs, and how many it cannot. */
export function matchCarried(
  items: readonly QueueItem[],
  library: readonly SongMeta[],
): { matched: QueueItem[]; missing: number } {
  const matched = items.flatMap((item) => {
    const song = findInLibrary(item.song, library);
    return song ? [{ ...item, song }] : [];
  });
  return { matched, missing: items.length - matched.length };
}

/** The queue with the carried entries behind its own; entries it already has are left out. */
export function appendCarried(
  queue: readonly QueueItem[],
  carried: readonly QueueItem[],
): readonly QueueItem[] {
  const have = new Set(queue.map((item) => item.id));
  const added = carried.filter((item) => !have.has(item.id));
  return added.length ? [...queue, ...added] : queue;
}
