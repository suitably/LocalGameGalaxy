/**
 * Taking the next song off the queue. The entry is removed by id from the latest queue, so a
 * song added in the same click (skip and queue for later, #921) is not lost.
 */
export const withoutQueueEntry = <T extends { id: string }>(queue: readonly T[], id: string): T[] =>
  queue.filter((entry) => entry.id !== id);
