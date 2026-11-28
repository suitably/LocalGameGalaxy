/**
 * Host → TV: the song queue, so a TV (popup window or cast screen) can show what plays next.
 * A cast screen shares neither this device's storage nor its BroadcastChannels, so the queue
 * travels with the other TV control messages. Only what the TV renders is sent.
 */
export const QUEUE_UPDATE_MESSAGE = 'QUEUE_UPDATE';

/** Entries sent to the TV; the scoreboard shows the next song and the queue length. */
export const TV_QUEUE_LIMIT = 50;

export interface TvQueueEntry {
  id: string;
  addedAt: number;
  song: { id: string; title: string; artist: string };
}

/** The JSON-safe queue of a `QUEUE_UPDATE` message (a host `QueueItem[]` fits). */
export const toTvQueue = (queue: readonly TvQueueEntry[]): TvQueueEntry[] =>
  queue.slice(0, TV_QUEUE_LIMIT).map(({ id, addedAt, song }) => ({
    id,
    addedAt,
    song: { id: song.id, title: song.title, artist: song.artist },
  }));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isEntry = (value: unknown): value is TvQueueEntry =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.addedAt === 'number' &&
  isRecord(value.song) &&
  typeof value.song.id === 'string' &&
  typeof value.song.title === 'string' &&
  typeof value.song.artist === 'string';

/** The queue from a `QUEUE_UPDATE` payload (`{ queue }`); null when the payload is malformed. */
export function parseTvQueue(payload: unknown): TvQueueEntry[] | null {
  if (!isRecord(payload) || !Array.isArray(payload.queue)) return null;
  return toTvQueue(payload.queue.filter(isEntry));
}
