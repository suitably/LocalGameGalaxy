/** Pure questions about a room game: who acts, which move counts, who was voted out. */
import { DEFAULT_ROLES } from './defaultRoles';
import type { GameState, NightAction, Role } from './types';
import { isWerewolf } from './utils';
import type { RoomSeat, WerewolfRoomState } from './werewolfRoomTypes';

/** Night moves per role that is called at night. */
export const NIGHT_MOVES: Partial<Record<Role, NightAction['type'][]>> = {
  CUPID: ['LINK_LOVERS'],
  GUARDIAN: ['PROTECT'],
  WEREWOLF: ['KILL'],
  WITCH: ['HEAL', 'KILL'],
  SEER: ['CHECK_ROLE'],
};

export const sameSeats = (a: RoomSeat[], b: RoomSeat[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id && p.name === b[i].name);
export const alive = (game: GameState, id: string) =>
  game.players.some((p) => p.id === id && p.isAlive);

/** Who plays: the roster without the host when it only narrates. */
export function seatedPlayers(roster: RoomSeat[], hostId: string, narrator: boolean): RoomSeat[] {
  return narrator ? roster.filter((p) => p.id !== hostId) : roster;
}

/** The role called right now, or `null` outside the night. */
export function currentNightRole(state: WerewolfRoomState): Role | null {
  if (state.game.phase !== 'NIGHT') return null;
  return state.nightOrder[state.nightStep] ?? null;
}

/** Living players whose phones act for `role` (all werewolves for the pack). */
export function nightActorIds(game: GameState, role: Role): string[] {
  return game.players
    .filter(
      (p) => p.isAlive && (role === 'WEREWOLF' ? isWerewolf(p, DEFAULT_ROLES) : p.role === role),
    )
    .map((p) => p.id);
}

/** Votes per player id. */
export function tallyRoomVotes(votes: Record<string, string>): Record<string, number> {
  const tally: Record<string, number> = {};
  // A skipped player's vote is `''` and counts for nobody.
  for (const target of Object.values(votes)) if (target) tally[target] = (tally[target] ?? 0) + 1;
  return tally;
}

/** The player with the most votes, or `null` on a tie. */
export function lynchedBy(votes: Record<string, string>): string | null {
  const ranked = Object.entries(tallyRoomVotes(votes)).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0 || ranked[0][1] === ranked[1]?.[1]) return null;
  return ranked[0][0];
}

const targetsOf = (action: NightAction): string[] => {
  if ('targetId' in action) return [action.targetId];
  if ('targetIds' in action) return [...action.targetIds];
  return [];
};

export function nightMoveValid(
  state: WerewolfRoomState,
  playerId: string,
  action: NightAction,
): boolean {
  const role = currentNightRole(state);
  if (!role || !nightActorIds(state.game, role).includes(playerId)) return false;
  if (!NIGHT_MOVES[role]?.includes(action.type)) return false;
  const targets = targetsOf(action);
  if (!targets.every((id) => alive(state.game, id))) return false;
  const me = state.game.players.find((p) => p.id === playerId);
  switch (action.type) {
    case 'LINK_LOVERS':
      return targets.length === 2 && targets[0] !== targets[1];
    case 'HEAL': {
      const target = state.game.players.find((p) => p.id === action.targetId);
      return !!me?.powerState.hasHealPotion && !!target?.powerState.isDeadSoon;
    }
    case 'KILL':
      return role !== 'WITCH' || !!me?.powerState.hasKillPotion;
    default:
      return true;
  }
}
