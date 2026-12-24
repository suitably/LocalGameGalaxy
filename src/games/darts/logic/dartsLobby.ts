import { defaultPlayerName } from '../../../lib/defaultPlayerName';
import type { LobbyPlayerItem } from '../../../modules/player-management';
import type { Player } from './dartsTypes';

/**
 * The players of the game as entries of the shared player list; the id marks who is who. Games
 * saved before the shared list may hold an empty name, which the setup showed as "Player 2".
 */
export const lobbyFromDarts = (players: readonly Player[]): LobbyPlayerItem[] =>
  players.map(({ id, name }, i) => ({ id, name: name.trim() || defaultPlayerName(i + 1) }));

/**
 * The edited list as players of the game. Whoever was in the game (`before`) keeps their id, so a
 * new name alone does not reset it. New players get a number nobody in the game had, else they
 * would take over the throws of a player who was removed.
 */
export const playersFromLobby = (
  lobby: readonly LobbyPlayerItem[],
  before: readonly Player[],
): Player[] => {
  let last = Math.max(0, ...before.map((p) => Number(p.id)).filter(Number.isFinite));
  return lobby.map(({ id, name }) => ({ id: id ?? String(++last), name }));
};
