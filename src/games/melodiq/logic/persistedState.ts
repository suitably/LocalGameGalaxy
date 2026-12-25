/**
 * Guards for state Melodiq persists in localStorage [ID: LOGIC-MELODIQ-PERSISTED-STATE]
 *
 * Each guard checks only what the reader dereferences, so every value the app ever wrote still
 * loads. Lists drop invalid entries and keep the valid ones; a wrong shape reads like a missing key.
 */
import { storage } from '../../../lib/storage';
import type { ActivePlayer, MelodiqParticipant, MelodiqProfile, UserProfile } from '../types';
import type { SongMeta } from '../db';
import type { ClientProfile } from './clientProfile';
import type { QueueItem } from '../hooks/queueContext';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isArray = (v: unknown): v is unknown[] => Array.isArray(v);
const hasStringId = (v: unknown): v is Record<string, unknown> & { id: string } =>
  isRecord(v) && typeof v.id === 'string';

/** Profile entries are looked up by `id`. */
export const isProfileEntry = (v: unknown): v is UserProfile & MelodiqProfile => hasStringId(v);
/** Singer entries (active session, current song) are plain objects. */
export const isSingerEntry = (v: unknown): v is ActivePlayer & MelodiqParticipant => isRecord(v);
/** Song metadata and queue songs are looked up by `id`. */
export const isSongMetaEntry = (v: unknown): v is SongMeta => hasStringId(v);
export const isHistoryEntry = (v: unknown): v is { id: string } => hasStringId(v);
/** A queue entry needs its id and a song object. */
export const isQueueEntry = (v: unknown): v is QueueItem => hasStringId(v) && isRecord(v.song);
/** The stored phone profile; the loader completes missing fields. */
export const isStoredClientProfile = (v: unknown): v is ClientProfile => isRecord(v);

/** Valid entries of the stored list, or null when the key is missing or holds no list. */
export function readList<T>(key: string, isEntry: (v: unknown) => v is T): T[] | null {
  const raw = storage.getValidated(key, isArray, null);
  return raw ? raw.filter(isEntry) : null;
}

/** Stores a list unless it is stored like this already: a write of a long list blocks the page. */
export function storeListIfChanged(key: string, list: readonly unknown[]): void {
  const json = JSON.stringify(list);
  if (storage.get(key, '') !== json) storage.set(key, json);
}

/** A stored list of strings (tracker URLs); other entries are dropped. */
export function readStringList(key: string): string[] {
  return readList(key, (v): v is string => typeof v === 'string') ?? [];
}

/** Mic slots by position: a non-string entry becomes an empty slot, so later slots keep their index. */
export function readSlotList(key: string): string[] {
  const raw = storage.getValidated(key, isArray, []);
  return raw.map((v) => (typeof v === 'string' ? v : ''));
}

/** A stored id-to-text map; entries with other values are dropped. */
export function readStringMap(key: string): Record<string, string> {
  const raw = storage.getValidated(key, isRecord, {});
  return Object.fromEntries(
    Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string'),
  );
}

/** The song playing before a reload; null when missing or invalid. */
export function readNowPlaying(key: string): SongMeta | null {
  return storage.getValidated(key, isSongMetaEntry, null);
}
