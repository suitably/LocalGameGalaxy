/**
 * Read-only rules of a Werewolf room game: who may act, who is waited for, how votes count
 * [ID: GAME-WEREWOLF-ROOM-RULES]
 */
import { DEFAULT_ROLES } from './defaultRoles';
import { lastNightsProtected } from './guardian';
import type { GameState, NightAction, Role } from './types';
import { isWerewolf } from './utils';
import type { RoomSeat, WerewolfRoomState } from './werewolfRoomTypes';

/**
 * Roles a room game can deal: their night turns work on the acting player's own phone. Without the
 * Little Girl: she peeks at the pack around one table, and on phones there is nothing to peek at.
 */
export const ROOM_ROLES: Role[] = [
  'VILLAGER',
  'WEREWOLF',
  'SEER',
  'WITCH',
  'HUNTER',
  'CUPID',
  'GUARDIAN',
  'WISE',
  'ANGEL',
];

/** Night moves per role that is called at night. */
export const NIGHT_MOVES: Partial<Record<Role, NightAction['type'][]>> = {
  CUPID: ['LINK_LOVERS'],
  GUARDIAN: ['PROTECT'],
  WEREWOLF: ['KILL'],
  WITCH: ['HEAL', 'KILL'],
  SEER: ['CHECK_ROLE'],
};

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

/**
 * Players the room waits for by day: unread role card, not ready, no vote yet. Empty at night, so
 * that nothing tells the host whose turn it is.
 */
export function waitingIds({ game, seen, ready, votes }: WerewolfRoomState): string[] {
  const ids = (players: GameState['players']) => players.map((p) => p.id);
  const living = ids(game.players.filter((p) => p.isAlive));
  switch (game.phase) {
    case 'ROLE_REVEAL':
      return ids(game.players).filter((id) => !seen.includes(id));
    case 'DAY':
      return living.filter((id) => !ready.includes(id));
    case 'VOTING':
      return living.filter((id) => !(id in votes));
    default:
      return [];
  }
}

/** Votes per player id; a skipped voter's empty vote counts for nobody. */
export function tallyRoomVotes(votes: Record<string, string>): Record<string, number> {
  const tally: Record<string, number> = {};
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
    case 'PROTECT':
      return action.targetId !== lastNightsProtected(me?.powerState, state.game.round);
    default:
      return true;
  }
}
