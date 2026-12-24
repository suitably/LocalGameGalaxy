import { isDefaultPlayerName } from '../../lib/defaultPlayerName';
import type { LobbyPlayerItem } from './types';

export const normalizePlayerItem = (
  item: string | LobbyPlayerItem,
  defaultRemote = false,
): LobbyPlayerItem => {
  if (typeof item === 'string') {
    return { name: item.trim(), isRemote: defaultRemote };
  }
  if (!item || typeof item !== 'object') return { name: '', isRemote: defaultRemote };
  return {
    name: (typeof item.name === 'string' ? item.name : '').trim(),
    isRemote: typeof item.isRemote === 'boolean' ? item.isRemote : defaultRemote,
    ...(item.typed === true ? { typed: true } : {}),
  };
};

export interface AddPlayerResult {
  success: boolean;
  reason?: 'empty' | 'max_reached' | 'duplicate';
  players: LobbyPlayerItem[];
}

const nameKey = (name: string) => name.trim().toLowerCase();

/** A default name nobody typed: it stands for a player whose name is not entered yet. */
export const isPlaceholder = (player: LobbyPlayerItem): boolean =>
  !player.typed && isDefaultPlayerName(player.name);

/** `player` (or a new one) under a name somebody entered. */
const withEnteredName = (player: Partial<LobbyPlayerItem>, name: string): LobbyPlayerItem => {
  const entered: LobbyPlayerItem = { ...player, name };
  delete entered.typed;
  if (isDefaultPlayerName(name)) entered.typed = true;
  return entered;
};

const replaceAt = (players: LobbyPlayerItem[], index: number, player: LobbyPlayerItem) =>
  players.map((p, i) => (i === index ? player : p));

/**
 * Adds a player. A real name takes the place of the first placeholder and is appended when there
 * is none. A default name typed on purpose claims its own placeholder or becomes one more player.
 */
export const addPlayerToLobby = (
  players: LobbyPlayerItem[],
  name: string,
  options?: {
    isRemote?: boolean;
    maxPlayers?: number;
  },
): AddPlayerResult => {
  const trimmed = name.trim();
  if (!trimmed) {
    return { success: false, reason: 'empty', players };
  }

  const isRemote = options?.isRemote ?? false;
  const same = players.findIndex((p) => nameKey(p.name) === nameKey(trimmed));
  if (same >= 0 && !isPlaceholder(players[same])) {
    return { success: false, reason: 'duplicate', players };
  }

  const target = isDefaultPlayerName(trimmed) ? same : players.findIndex(isPlaceholder);
  if (target >= 0) {
    const player = withEnteredName({ ...players[target], isRemote }, trimmed);
    return { success: true, players: replaceAt(players, target, player) };
  }

  if (options?.maxPlayers !== undefined && players.length >= options.maxPlayers) {
    return { success: false, reason: 'max_reached', players };
  }
  return { success: true, players: [...players, withEnteredName({ isRemote }, trimmed)] };
};

/** Gives the player at `index` another name; fails when it is empty or another player has it. */
export const renamePlayerInLobby = (
  players: LobbyPlayerItem[],
  index: number,
  name: string,
): AddPlayerResult => {
  const player = players[index];
  if (!player) return { success: false, players };
  const trimmed = name.trim();
  if (!trimmed) return { success: false, reason: 'empty', players };
  if (trimmed === player.name) return { success: true, players };
  if (players.some((p, i) => i !== index && nameKey(p.name) === nameKey(trimmed))) {
    return { success: false, reason: 'duplicate', players };
  }
  return { success: true, players: replaceAt(players, index, withEnteredName(player, trimmed)) };
};

export const removePlayerFromLobby = (
  players: LobbyPlayerItem[],
  nameOrIndex: string | number,
): LobbyPlayerItem[] => {
  if (typeof nameOrIndex === 'number') {
    return players.filter((_, idx) => idx !== nameOrIndex);
  }
  const target = nameOrIndex.trim().toLowerCase();
  return players.filter((p) => p.name.trim().toLowerCase() !== target);
};

export const togglePlayerRemoteInLobby = (
  players: LobbyPlayerItem[],
  name: string,
): LobbyPlayerItem[] => {
  const target = name.trim().toLowerCase();
  return players.map((p) =>
    p.name.trim().toLowerCase() === target ? { ...p, isRemote: !p.isRemote } : p,
  );
};

/**
 * Ids of the players that sit at this device after a game was created from the lobby.
 * Lobby entries map to game players by index; remote entries are excluded. Falls back to the
 * first player so the creating device always controls someone.
 */
export const localPlayerIdsForDevice = (
  gamePlayers: { id: string; isRemote?: boolean }[],
  lobbyPlayers: LobbyPlayerItem[],
): string[] => {
  const local = gamePlayers.filter((p, index) => {
    const lobbyMatch = lobbyPlayers[index];
    return lobbyMatch ? !lobbyMatch.isRemote : !p.isRemote;
  });
  if (local.length > 0) return local.map((p) => p.id);
  return gamePlayers.length > 0 ? [gamePlayers[0].id] : [];
};
