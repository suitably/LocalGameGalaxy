/**
 * The rules of the automatic separation queue (ADR-0015 decision 4, scope `process`): what needs
 * separation, which song is next and when a failed one is tried again. Pure.
 */

export type AutoSource = 'backlog' | 'download' | 'asked';

export interface AutoItem {
  songId: string;
  title: string;
  artist: string;
  source: AutoSource;
  addedAt: number;
  /** Failed tries of the song itself; a device that is away or busy counts none. */
  attempts: number;
  /** Not sent before this time. */
  notBefore: number;
  /** Sent to a device and followed by the runner. */
  sent: boolean;
  /** Given up: left out until the owner asks again. */
  failed: boolean;
  error: string | null;
}

const MAX_ATTEMPTS = 3;
/** Pause after the first and after the second failed try. */
const RETRY_PAUSES_MS = [60_000, 10 * 60_000];

/** A karaoke song with its recording and without both stems. */
export const needsSeparation = (song: {
  hasText: boolean;
  hasStems: boolean;
  hasRecording: boolean;
}): boolean => song.hasText && !song.hasStems && song.hasRecording;

export const newItem = (
  song: { songId: string; title: string; artist: string },
  source: AutoSource,
  now: number,
): AutoItem => ({
  songId: song.songId,
  title: song.title,
  artist: song.artist,
  source,
  addedAt: now,
  attempts: 0,
  notBefore: 0,
  sent: false,
  failed: false,
  error: null,
});

/** One entry per song: an entry that is there stays, also one that was given up. */
export function addItems(items: AutoItem[], added: AutoItem[]): AutoItem[] {
  const known = new Set(items.map((item) => item.songId));
  const fresh: AutoItem[] = [];
  for (const item of added) {
    if (known.has(item.songId)) continue;
    known.add(item.songId);
    fresh.push(item);
  }
  return [...items, ...fresh];
}

/** The songs the queue has not judged yet: neither in it nor taken out of it. */
export function unqueued<T extends { id: string }>(
  songs: T[],
  items: AutoItem[],
  excluded: string[],
): T[] {
  const known = new Set([...items.map((item) => item.songId), ...excluded]);
  return songs.filter((song) => !known.has(song.id));
}

const RANK: Record<AutoSource, number> = { asked: 0, download: 1, backlog: 2 };

/**
 * The waiting songs in the order they are sent: what the play queue holds (in its order) or what
 * was asked for by hand, then new downloads, then the backlog; within each the oldest first.
 */
export function sendOrder(items: AutoItem[], playQueue: string[]): AutoItem[] {
  const place = (item: AutoItem): number => {
    const index = playQueue.indexOf(item.songId);
    return index === -1 ? playQueue.length : index;
  };
  const rank = (item: AutoItem): number =>
    playQueue.includes(item.songId) ? 0 : RANK[item.source];
  return items
    .filter((item) => !item.failed && !item.sent)
    .sort((a, b) => rank(a) - rank(b) || place(a) - place(b) || a.addedAt - b.addedAt);
}

/** The next song that may be sent now; one that waits for its retry does not hold back others. */
export const nextItem = (items: AutoItem[], playQueue: string[], now: number): AutoItem | null =>
  sendOrder(items, playQueue).find((item) => item.notBefore <= now) ?? null;

/** After a failed try of the song: tried again later, or given up with the reason. */
export function afterFailure(item: AutoItem, error: string, now: number): AutoItem {
  const attempts = item.attempts + 1;
  const failed = attempts >= MAX_ATTEMPTS;
  return {
    ...item,
    attempts,
    sent: false,
    failed,
    error,
    notBefore: failed ? 0 : now + RETRY_PAUSES_MS[attempts - 1],
  };
}

/** The owner asks again: as new, and before the backlog. */
export const askedAgain = (item: AutoItem): AutoItem => ({
  ...item,
  source: 'asked',
  attempts: 0,
  notBefore: 0,
  failed: false,
  error: null,
});
