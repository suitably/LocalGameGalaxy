/** Pure helpers of the library sharing screen (ADR-0015 decision 4). */
import { queryMatcher } from '../utils/searchText';
import type { PullItemState, PullItemStatus, PullManifestItem } from './libraryShareApi';

type ItemRef = Pick<PullManifestItem, 'kind' | 'id'>;

/** Stable key of an item across manifest and job state. */
export const itemKey = (item: ItemRef): string => `${item.kind}:${item.id}`;

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** A size for display, e.g. `12.3 MB`; the number is formatted for `locale`. */
export function formatBytes(bytes: number, locale?: string): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${number} ${UNITS[unit]}`;
}

/** Items whose title or creator has every word of the query (`queryMatcher`); all for an empty one. */
export function filterItems<T extends Pick<PullManifestItem, 'title' | 'creator'>>(
  items: T[],
  query: string,
): T[] {
  const matches = queryMatcher(query);
  return items.filter((i) => matches(`${i.title} ${i.creator ?? ''}`));
}

/** Adds the key, or removes it when it is already chosen. */
export function toggleKey(selected: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(selected);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** Chooses every listed item, or none when all of them are already chosen. */
export function toggleAll(selected: ReadonlySet<string>, listed: ItemRef[]): Set<string> {
  const keys = listed.map(itemKey);
  const next = new Set(selected);
  const allChosen = keys.length > 0 && keys.every((k) => next.has(k));
  for (const k of keys) {
    if (allChosen) next.delete(k);
    else next.add(k);
  }
  return next;
}

/** The chosen items that the manifest still lists, with their total size. */
export function selectionOf(
  items: PullManifestItem[],
  selected: ReadonlySet<string>,
): { items: PullManifestItem[]; bytes: number } {
  const chosen = items.filter((i) => selected.has(itemKey(i)));
  return { items: chosen, bytes: chosen.reduce((sum, i) => sum + i.bytes, 0) };
}

export interface PullProgress {
  /** 0–100 over all items of the job. */
  percent: number;
  counts: Record<PullItemStatus, number>;
  /** Every item reached an end state. */
  finished: boolean;
}

const END_STATES: PullItemStatus[] = ['done', 'present', 'differs', 'error', 'cancelled'];

/** Overall progress of a copy job by bytes; an item that ended counts as complete. */
export function pullProgress(items: PullItemState[]): PullProgress {
  const counts: Record<PullItemStatus, number> = {
    pending: 0,
    running: 0,
    done: 0,
    present: 0,
    differs: 0,
    error: 0,
    cancelled: 0,
  };
  let done = 0;
  let total = 0;
  for (const item of items) {
    counts[item.status] += 1;
    const ended = END_STATES.includes(item.status);
    total += item.bytesTotal;
    done += ended ? item.bytesTotal : Math.min(item.bytesDone, item.bytesTotal);
  }
  const finished = items.length > 0 && items.every((i) => END_STATES.includes(i.status));
  const percent = finished ? 100 : total > 0 ? Math.floor((done / total) * 100) : 0;
  return { percent, counts, finished };
}

/** Whole minutes until `expiresAt`, never negative. */
export const minutesLeft = (expiresAt: number, now: number): number =>
  Math.max(0, Math.ceil((expiresAt - now) / 60_000));

/** The one-time code in groups of four, easier to read aloud and type. */
export const groupCode = (code: string): string => code.replace(/(.{4})(?=.)/g, '$1 ');

/** A typed code without the spaces of `groupCode`. */
export const normalizeCode = (typed: string): string => typed.replace(/\s+/g, '').toLowerCase();
