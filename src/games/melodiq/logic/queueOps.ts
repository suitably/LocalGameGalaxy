import type { SongMeta } from '../db';
import type { MelodiqParticipant } from '../types';
import type { ToggleParticipantProfile } from './queueParticipantUtils';
import {
  addParticipantIfAbsent,
  moveParticipant,
  toggleParticipant,
} from './queueParticipantUtils';
import { withoutQueueEntry } from './queuePop';

/** Minimal shape the pure queue transforms need; `QueueItem` satisfies it. */
export interface QueueEntryLike {
  id: string;
  song: SongMeta;
  participants?: MelodiqParticipant[];
}

export const appendEntry = <T extends QueueEntryLike>(queue: readonly T[], item: T): T[] => [
  ...queue,
  item,
];

export const prependEntry = <T extends QueueEntryLike>(queue: readonly T[], item: T): T[] => [
  item,
  ...queue,
];

export const removeEntry = withoutQueueEntry;

export const replaceEntrySong = <T extends QueueEntryLike>(
  queue: readonly T[],
  itemId: string,
  song: SongMeta,
): T[] => queue.map((item) => (item.id === itemId ? { ...item, song } : item));

/** Returns the same array when an index is out of range. */
export const moveEntry = <T extends QueueEntryLike>(
  queue: readonly T[],
  fromIndex: number,
  toIndex: number,
): readonly T[] => {
  if (fromIndex < 0 || fromIndex >= queue.length || toIndex < 0 || toIndex >= queue.length) {
    return queue;
  }
  const next = [...queue];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
};

/**
 * Moves the entry with this id so it ends up at `toIndex` of the resulting queue (the same
 * position `moveEntry` gives it). Returns the same array for an unknown id, an out-of-range
 * `toIndex` or when the entry already sits there.
 */
export const moveEntryById = <T extends QueueEntryLike>(
  queue: readonly T[],
  itemId: string,
  toIndex: number,
): readonly T[] => {
  const fromIndex = queue.findIndex((item) => item.id === itemId);
  if (fromIndex < 0 || fromIndex === toIndex) return queue;
  return moveEntry(queue, fromIndex, toIndex);
};

export const toggleEntryParticipant = <T extends QueueEntryLike>(
  queue: readonly T[],
  itemId: string,
  deviceId: string,
  profile: ToggleParticipantProfile,
): T[] =>
  queue.map((item) =>
    item.id === itemId
      ? { ...item, participants: toggleParticipant(item.participants || [], deviceId, profile) }
      : item,
  );

export const reorderEntryParticipant = <T extends QueueEntryLike>(
  queue: readonly T[],
  itemId: string,
  startIndex: number,
  endIndex: number,
): T[] =>
  queue.map((item) =>
    item.id === itemId
      ? { ...item, participants: moveParticipant(item.participants || [], startIndex, endIndex) }
      : item,
  );

/** Waiting entries that do not list the phone yet (ids in queue order). */
export const entriesMissingParticipant = (
  queue: readonly QueueEntryLike[],
  id: string,
  profile?: ToggleParticipantProfile,
): string[] =>
  queue
    .filter((item) => {
      const list = item.participants || [];
      return addParticipantIfAbsent(list, id, profile) !== list;
    })
    .map((item) => item.id);
