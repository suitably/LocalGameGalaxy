/**
 * gameRelayStorage.ts - Game-Scoped Relay URL Storage
 *
 * Stores relay and push server URLs in persistent storage per game session.
 * Using persistent storage ensures the relay URL survives
 * tab/app closures, which is critical for Web Push registration to persist
 * when the browser is closed and reopened.
 *
 * Each entry is stored with a timestamp and automatically cleaned up after 7 days.
 */

import { storage, STORAGE_PREFIXES } from '../storage';
import { getPushRelayUrl } from './pushSettings';

const STORAGE_PREFIX = STORAGE_PREFIXES.GAME_RELAY;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface RelayEntry {
  url: string;
  updatedAt: number;
}

/** The stored entry of a game, or `null` when there is none or it is expired or unreadable. */
function readEntry(key: string): RelayEntry | null {
  const raw = storage.get(key)?.trim();
  if (!raw) return null;
  let entry: Partial<RelayEntry> | null;
  try {
    entry = JSON.parse(raw) as Partial<RelayEntry> | null;
  } catch {
    if (raw.startsWith('{')) return null;
    // Format before the TTL: the plain address. Stored again with the time from which it counts.
    const migrated: RelayEntry = { url: raw, updatedAt: Date.now() };
    storage.setJson(key, migrated);
    return migrated;
  }
  if (typeof entry?.url !== 'string' || typeof entry.updatedAt !== 'number') return null;
  return Date.now() - entry.updatedAt < MAX_AGE_MS ? (entry as RelayEntry) : null;
}

export const gameRelayStorage = {
  /**
   * Sets the relay URL for a specific game room/session.
   */
  setGameRelay(gameId: string, relayUrl: string): void {
    if (typeof window === 'undefined' || !gameId) return;
    const cleanUrl = relayUrl ? relayUrl.trim().replace(/\/$/, '') : '';
    if (cleanUrl) {
      const entry: RelayEntry = { url: cleanUrl, updatedAt: Date.now() };
      storage.setJson(`${STORAGE_PREFIX}${gameId}`, entry);
    } else {
      storage.remove(`${STORAGE_PREFIX}${gameId}`);
    }

    // Opportunistically clean up stale entries
    this.cleanupStaleEntries();
  },

  /**
   * Gets the relay URL for a specific game room.
   * Priority:
   * 1. Persistent storage for this specific game (with TTL check)
   * 2. Host's active helper server URL (if enabled in storage)
   */
  getGameRelay(gameId: string): string | null {
    if (typeof window === 'undefined' || !gameId) return null;

    // 1. Check storage for this game
    const key = `${STORAGE_PREFIX}${gameId}`;
    const entry = readEntry(key);
    if (entry) return entry.url;
    storage.remove(key);

    // 2. Fallback to global push relay URL (configured in Settings → Notifications)
    return getPushRelayUrl();
  },

  /**
   * Resolves the receiver's effective relay URL:
   * 1. Receiver's own relay URL if specified on their player record
   * 2. Fallback to game-level host relay
   */
  getEffectiveRelay(gameId: string, playerRelayUrl?: string): string | null {
    if (playerRelayUrl && playerRelayUrl.trim()) {
      return playerRelayUrl.trim().replace(/\/$/, '');
    }
    return this.getGameRelay(gameId);
  },

  /**
   * Clears game-specific relay storage.
   */
  clearGameRelay(gameId: string): void {
    if (typeof window === 'undefined' || !gameId) return;
    storage.remove(`${STORAGE_PREFIX}${gameId}`);
  },

  /**
   * Removes relay entries that are older than MAX_AGE_MS or unreadable.
   * Runs opportunistically during setGameRelay to avoid buildup.
   */
  cleanupStaleEntries(): void {
    if (typeof window === 'undefined') return;
    for (const key of storage.findKeysWithPrefix(STORAGE_PREFIX)) {
      if (!readEntry(key)) storage.remove(key);
    }
  },
};
