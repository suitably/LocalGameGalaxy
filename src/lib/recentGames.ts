/**
 * The games opened last on this device, for the hub's "Played recently" [ID: LIB-RECENT-GAMES]
 *
 * Only catalogue ids, newest first; the list never leaves the device.
 */
import { gameRegistry } from './gameRegistry';
import { findEntry } from './catalog/views';
import { storage, STORAGE_KEYS } from './storage';

/** More than the hub shows, so an id that is gone from the catalogue leaves no gap. */
const KEPT = 8;

const isIdList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((id) => typeof id === 'string');

export const loadRecentGames = (): string[] =>
  storage.getValidated(STORAGE_KEYS.RECENT_GAMES, isIdList, []);

/**
 * The entry somebody plays at an address, or null for the hub, the settings, a lobby and the
 * game list of a place. A game on the Spieltisch counts as itself, an own or imported one as the
 * Spieltisch.
 */
export function playedEntryId(pathname: string, search: string): string | null {
  if (!pathname.startsWith('/games/')) return null;
  const page = gameRegistry.findGameByPath(pathname);
  if (page?.kind !== 'place') return page?.id ?? null;
  const gameId = new URLSearchParams(search).get('gameId');
  if (!gameId) return null;
  const game = findEntry(gameId);
  return game?.launch.type === 'tabletop' ? game.id : page.id;
}

export function recordPlayed(id: string): void {
  const before = loadRecentGames();
  if (before[0] === id) return;
  const next = [id, ...before.filter((other) => other !== id)].slice(0, KEPT);
  storage.setJson(STORAGE_KEYS.RECENT_GAMES, next);
}
