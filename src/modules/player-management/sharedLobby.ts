import { isDefaultPlayerName } from '../../lib/defaultPlayerName';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import {
  mergeIntoRoster,
  parseRoster,
  renameInRoster,
  rosterForGame,
  shownRosterCount,
  type RosterPlayer,
  type RosterView,
} from './localRoster';
import type { LobbyPlayerItem } from './types';

export interface SharedLobby {
  /** The list the game starts with. */
  players: LobbyPlayerItem[];
  /** Stores the game's list; does nothing while the player has not changed anything. */
  save: (players: LobbyPlayerItem[]) => void;
}

/**
 * Opens the shared roster for one game. `oldPlayers` is the game's own list from before the
 * shared roster (null when it has none). It is used only while no shared roster is stored.
 *
 * An old list that holds nothing but default names is shown but not stored: every setup screen
 * used to save its defaults on first open, and storing them here would keep the real names in
 * another game's old list from being taken over.
 */
export const openSharedLobby = (
  view: RosterView,
  oldPlayers: LobbyPlayerItem[] | null,
): SharedLobby => {
  const stored = storage.getJson<unknown>(STORAGE_KEYS.LOCAL_ROSTER, null);
  const isStored = Array.isArray(stored);
  let roster: RosterPlayer[] = isStored
    ? parseRoster(stored)
    : mergeIntoRoster([], oldPlayers ?? [], 0, view.scope);
  let migrationPending = !isStored && roster.some((p) => !isDefaultPlayerName(p.name));

  const players = rosterForGame(roster, view);
  let shownCount = shownRosterCount(roster, view.maxPlayers);
  let saved = players;

  const save = (next: LobbyPlayerItem[]) => {
    if (next === saved && !migrationPending) return;
    if (next !== saved) {
      const renamed = renameInRoster(roster, saved, next);
      roster = mergeIntoRoster(renamed, next, shownCount, view.scope);
      shownCount = next.length;
      saved = next;
    }
    migrationPending = false;
    storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, roster);
  };

  return { players, save };
};
