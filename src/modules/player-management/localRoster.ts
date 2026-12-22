/**
 * The player list all single-device games share [ID: MOD-LOCAL-ROSTER], stored under
 * `STORAGE_KEYS.LOCAL_ROSTER`. Pure rules; `sharedLobby.ts` does the reading and writing.
 */
import type { LobbyPlayerItem } from './types';

export interface RosterPlayer {
  name: string;
  /**
   * Games (by their `scope`, the game's own storage key) in which this player sits at another
   * device. Kept per game, so a player who is remote in GuessArt stays local everywhere else.
   */
  remoteIn?: string[];
}

export interface RosterView {
  minPlayers: number;
  maxPlayers?: number;
  /** Default names of the game; an empty roster shows all of them. */
  defaults: LobbyPlayerItem[];
  /** The game asking, for its `remoteIn` flags. */
  scope: string;
}

/** Same comparison as `addPlayerToLobby`: trimmed, case-insensitive. */
const nameKey = (name: string) => name.trim().toLowerCase();

/** Drops nameless entries and later duplicates. */
const uniqueByName = <T extends { name: string }>(players: T[]): T[] => {
  const seen = new Set<string>(['']);
  return players.filter((p) => {
    const key = nameKey(p.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Reads a stored roster; anything that is not a named player is dropped. */
export const parseRoster = (raw: unknown[]): RosterPlayer[] =>
  uniqueByName(
    raw.flatMap((entry): RosterPlayer[] => {
      if (!entry || typeof entry !== 'object' || !('name' in entry)) return [];
      if (typeof entry.name !== 'string') return [];
      const remoteIn =
        'remoteIn' in entry && Array.isArray(entry.remoteIn)
          ? entry.remoteIn.filter((s): s is string => typeof s === 'string')
          : [];
      const name = entry.name.trim();
      return [remoteIn.length > 0 ? { name, remoteIn } : { name }];
    }),
  );

/** How many roster players the game can show; the ones after them stay hidden. */
export const shownRosterCount = (roster: RosterPlayer[], maxPlayers?: number): number =>
  Math.min(roster.length, maxPlayers ?? roster.length);

/** The list a game shows: cut to its maximum, filled up to its minimum with default names. */
export const rosterForGame = (roster: RosterPlayer[], view: RosterView): LobbyPlayerItem[] => {
  const shown = roster.slice(0, shownRosterCount(roster, view.maxPlayers)).map((p) => ({
    name: p.name,
    isRemote: p.remoteIn?.includes(view.scope) ?? false,
  }));
  const target =
    roster.length === 0 ? Math.max(view.minPlayers, view.defaults.length) : view.minPlayers;
  const taken = new Set(shown.map((p) => nameKey(p.name)));
  const fill = view.defaults
    .filter((p) => !taken.has(nameKey(p.name)))
    .slice(0, Math.max(0, target - shown.length))
    .map((p) => ({ name: p.name, isRemote: p.isRemote ?? false }));
  return [...shown, ...fill].slice(0, view.maxPlayers);
};

/**
 * Writes a game's edited list back. The first `shownCount` roster players were on the game's
 * screen and are replaced by its list; the others were hidden and stay at the end.
 */
export const mergeIntoRoster = (
  roster: RosterPlayer[],
  gamePlayers: LobbyPlayerItem[],
  shownCount: number,
  scope: string,
): RosterPlayer[] => {
  const before = new Map(roster.map((p) => [nameKey(p.name), p]));
  const edited = gamePlayers.map((p): RosterPlayer => {
    const otherGames = (before.get(nameKey(p.name))?.remoteIn ?? []).filter((s) => s !== scope);
    const remoteIn = p.isRemote ? [...otherGames, scope] : otherGames;
    const name = p.name.trim();
    return remoteIn.length > 0 ? { name, remoteIn } : { name };
  });
  return uniqueByName([...edited, ...roster.slice(shownCount)]);
};
