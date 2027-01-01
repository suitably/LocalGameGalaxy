/**
 * The song list kept for the next start, before the server or host answers
 * [ID: LOGIC-MELODIQ-STORED-SONGS]
 *
 * In the Cache API: a large library does not fit into localStorage, and would take the room of
 * settings and running games there (#2591). Only a copy, so a failed write says nothing to the user.
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { withoutRemoteSongs } from './remoteLibrary';

const CACHE_NAME = 'melodiq-api-cache';

/** Where this device's own list of the server at `helperUrl` is kept. */
export const serverListKey = (helperUrl: string) => `${helperUrl.replace(/\/$/, '')}/api/songs`;
/** A phone's copy of its host's list: kept apart, so it never passes them off as its own (#1241). */
export const PHONE_LIST_KEY = '/melodiq-phone/api/songs';

/** The stored list as the server or host sent it; null when there is none. */
export async function readStoredSongs(key: string): Promise<Record<string, unknown>[] | null> {
  try {
    if (!('caches' in window)) return null;
    const stored = await (await caches.open(CACHE_NAME)).match(key);
    const songs: unknown = await stored?.json();
    return Array.isArray(songs) && songs.length > 0 ? songs : null;
  } catch (e) {
    console.warn('[StoredServerSongs] Cache API read failed:', e);
    return null;
  }
}

/** Keeps the list, without the songs of other devices. */
export async function storeSongs(key: string, songs: unknown[]): Promise<void> {
  try {
    if (!('caches' in window)) return;
    const cache = await caches.open(CACHE_NAME);
    await cache.put(key, new Response(JSON.stringify(withoutRemoteSongs(songs))));
  } catch {
    // only a copy: the next start waits for the server
  }
}

/** Forgets both lists, e.g. after a song was deleted. */
export async function clearStoredSongs(): Promise<void> {
  try {
    if ('caches' in window) await caches.delete(CACHE_NAME);
  } catch {
    // the next answer replaces them
  }
}

/** Removes the lists that versions before #2591 kept in localStorage. */
export function removeOldStoredSongs(): void {
  storage.remove(STORAGE_KEYS.MELODIQ_META_CACHE);
  storage.remove(STORAGE_KEYS.MELODIQ_PHONE_META_CACHE);
  storage.remove(STORAGE_KEYS.MELODIQ_META_CACHE_LEGACY);
}
