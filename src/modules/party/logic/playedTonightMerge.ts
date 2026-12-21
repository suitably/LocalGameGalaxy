/**
 * Merging and reading "played tonight" lists (ADR-0015 decision 3): append-only, union by item
 * id. `mergePlayed` is commutative, associative and idempotent, so hosts reach the same list in
 * whatever order the room delivers their additions.
 */
import type { PlayedItem, PlayedItemType, PlayedSource } from './playedTonight';

/** Bounds for a list that arrives from another device. */
export const MAX_PLAYED_ITEMS = 1000;
const MAX_TEXT = 300;
const MAX_LIST = 500;

// keys sorted, so equal items give equal text on every device
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );

/**
 * Which of two entries with the same id stays: the higher version, then the earlier one, then
 * the smaller device id, then the smaller canonical text. A total order, so every host picks the same.
 */
export function pickPlayed(a: PlayedItem, b: PlayedItem): PlayedItem {
  if (a.version !== b.version) return a.version > b.version ? a : b;
  if (a.addedAt !== b.addedAt) return a.addedAt < b.addedAt ? a : b;
  if (a.addedBy !== b.addedBy) return a.addedBy < b.addedBy ? a : b;
  return canonical(a) <= canonical(b) ? a : b;
}

const inOrder = (a: PlayedItem, b: PlayedItem): number =>
  a.addedAt - b.addedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Union of the lists by id, in order of first use. Nothing is ever removed. */
export function mergePlayed(...lists: readonly PlayedItem[][]): PlayedItem[] {
  const byId = new Map<string, PlayedItem>();
  for (const item of lists.flat()) {
    const known = byId.get(item.id);
    byId.set(item.id, known ? pickPlayed(known, item) : item);
  }
  return [...byId.values()].sort(inOrder);
}

/** The list with one more item (a no-op when it is already there and not newer). */
export const addPlayed = (list: PlayedItem[], item: PlayedItem): PlayedItem[] =>
  mergePlayed(list, [item]);

/** Items of `list` that `known` lacks or holds in an older version: what to send to a peer. */
export function missingFrom(list: PlayedItem[], known: PlayedItem[]): PlayedItem[] {
  const byId = new Map(known.map((item) => [item.id, item]));
  return list.filter((item) => {
    const other = byId.get(item.id);
    return !other || (pickPlayed(other, item) === item && canonical(other) !== canonical(item));
  });
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_TEXT;
const isName = (v: unknown): v is string => isText(v) && v.trim() !== '';
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function parseSource(raw: unknown): PlayedSource | null {
  if (!isRecord(raw)) return null;
  if (raw.type === 'usdb' && isText(raw.usdbId) && /^\d{1,12}$/.test(raw.usdbId)) {
    return { type: 'usdb', usdbId: raw.usdbId };
  }
  if (raw.type === 'usdb-search' && isName(raw.artist) && isName(raw.title)) {
    return { type: 'usdb-search', artist: raw.artist, title: raw.title };
  }
  if (raw.type === 'video-url' && isText(raw.url) && /^https?:\/\//i.test(raw.url)) {
    return { type: 'video-url', url: raw.url };
  }
  if (raw.type === 'workshop' && isText(raw.workshopId) && /^\d{1,20}$/.test(raw.workshopId)) {
    return { type: 'workshop', workshopId: raw.workshopId };
  }
  return null;
}

const parseSources = (raw: unknown): PlayedSource[] =>
  Array.isArray(raw)
    ? raw
        .slice(0, 10)
        .map(parseSource)
        .filter((s): s is PlayedSource => s !== null)
    : [];

const PREFIX: Record<PlayedItemType, string> = {
  song: 'song:',
  tabletop: 'tabletop:',
  playlist: 'playlist:',
  score: 'score:',
};

/** One item from another device, rebuilt field by field; null when it is not well-formed. */
export function parsePlayedItem(raw: unknown): PlayedItem | null {
  if (!isRecord(raw) || !isName(raw.id) || !isTime(raw.addedAt) || !isName(raw.addedBy)) {
    return null;
  }
  const type = raw.type as PlayedItemType;
  if (!(type in PREFIX) || !raw.id.startsWith(PREFIX[type])) return null;
  const base = {
    id: raw.id,
    addedAt: raw.addedAt,
    addedBy: raw.addedBy,
    version: isTime(raw.version) ? raw.version : 0,
  };
  switch (type) {
    case 'song':
      if (!isName(raw.title) || !isText(raw.artist)) return null;
      return {
        ...base,
        type,
        title: raw.title,
        artist: raw.artist,
        sources: parseSources(raw.sources),
      };
    case 'tabletop':
      if (!isName(raw.name)) return null;
      return {
        ...base,
        type,
        name: raw.name,
        author: isName(raw.author) ? raw.author : null,
        sources: parseSources(raw.sources),
      };
    case 'playlist':
      if (!isName(raw.name) || !Array.isArray(raw.songIds)) return null;
      return {
        ...base,
        type,
        name: raw.name,
        songIds: raw.songIds.filter(isName).slice(0, MAX_LIST),
      };
    case 'score': {
      if (!isName(raw.gameId) || !isRecord(raw.scores)) return null;
      const scores = Object.entries(raw.scores)
        .filter((e): e is [string, number] => isName(e[0]) && Number.isFinite(e[1]))
        .slice(0, MAX_LIST);
      return { ...base, type, gameId: raw.gameId, scores: Object.fromEntries(scores) };
    }
    default:
      return null;
  }
}

/** A list from another device: malformed items are dropped, at most `MAX_PLAYED_ITEMS` are read. */
export function parsePlayedList(raw: unknown): PlayedItem[] {
  if (!Array.isArray(raw)) return [];
  const items = raw
    .slice(0, MAX_PLAYED_ITEMS)
    .map(parsePlayedItem)
    .filter((item): item is PlayedItem => item !== null);
  return mergePlayed(items);
}
