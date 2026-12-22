/**
 * "Played tonight" of one party room, synced between devices [ID: MOD-PARTY-PLAYED-STORE]
 *
 * Every change is published as the whole merged list on channel `played_<roomId>` with
 * `kind: 'state'`: the broker keeps only the last state message per channel, so a late joiner
 * gets everything. A device that receives a list lacking something it knows answers with the
 * union, so hosts converge. The list is kept in local storage, so it survives a restart of the
 * app; items older than `PLAYED_TTL_MS` are dropped, so a reused room code starts fresh.
 */
import { storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { getRoomTransport, type RoomTransport } from '../../room-game';
import type { PlayedItem } from './playedTonight';
import { MAX_PLAYED_ITEMS, mergePlayed, missingFrom, parsePlayedList } from './playedTonightMerge';

export const PLAYED_TTL_MS = 24 * 60 * 60 * 1000;

interface PlayedMessage {
  kind: 'state';
  items: PlayedItem[];
}

export interface PlayedRoom {
  /** The current list, in order of first use; a new array after every change. */
  items(): PlayedItem[];
  add(item: PlayedItem): void;
  subscribe(listener: () => void): () => void;
  close(): void;
}

export interface PlayedRoomOptions {
  transport?: RoomTransport;
  /** Whether this device answers an incomplete list (hosts and devices with a server). */
  answers?: () => boolean;
  now?: () => number;
}

const current = (items: PlayedItem[], now: number): PlayedItem[] =>
  items.filter((item) => now - item.addedAt < PLAYED_TTL_MS).slice(-MAX_PLAYED_ITEMS);

export function createPlayedRoom(roomId: string, options: PlayedRoomOptions = {}): PlayedRoom {
  const { transport = getRoomTransport(roomId), answers = () => true, now = Date.now } = options;
  const key = `${STORAGE_PREFIXES.PLAYED_TONIGHT}${roomId}`;
  const channel = `played_${roomId}`;
  const listeners = new Set<() => void>();
  let list = current(parsePlayedList(storage.getJson<unknown>(key, [])), now());

  const keep = (next: PlayedItem[]): boolean => {
    if (JSON.stringify(next) === JSON.stringify(list)) return false;
    list = next;
    storage.setJson(key, list);
    listeners.forEach((listener) => listener());
    return true;
  };
  const publish = () => transport.publish(channel, { kind: 'state', items: list } as PlayedMessage);

  const unsubscribe = transport.subscribe(channel, (msg) => {
    const raw = (msg as Partial<PlayedMessage> | null)?.items;
    const received = current(parsePlayedList(raw), now());
    keep(current(mergePlayed(list, received), now()));
    if (answers() && missingFrom(list, received).length > 0) publish();
  });

  return {
    items: () => list,
    add(item) {
      if (keep(current(mergePlayed(list, [item]), now()))) publish();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      unsubscribe();
      listeners.clear();
    },
  };
}
