/**
 * Werewolf with everyone on their own device [ID: GAME-WEREWOLF-ROOM]
 *
 * The party host runs this reducer in a sealed room peer (`useWerewolfRoom`); each device only
 * receives its own view (`werewolfRoomView`). Roles, night resolution, the hunter and the win
 * check stay in the pass-and-play engine (`gameReducer`); this layer adds what a room needs:
 * every player confirms their role card, the night calls one role after the other and only that
 * role's phones act (the wolves vote as a pack, against a timer), the vote starts when more than
 * half of the living are ready and everyone votes on their phone; no player steers the game.
 * Setup is done by whoever opened the room. That device runs the game and narrates; with
 * `narrator` it has no role at all (a TV or a game master).
 */
import { DEFAULT_ROLES } from './defaultRoles';
import { gameReducer } from './gameReducer';
import { getNightRolesToAct } from './nightRoles';
import {
  INITIAL_STATE,
  type GamePhase,
  type GameState,
  type NightAction,
  type Role,
} from './types';
import { getWinningFaction, isWerewolf } from './utils';

/** Roles a room game can deal: their night turns work on the acting player's own phone. */
export const ROOM_ROLES: Role[] = [
  'VILLAGER',
  'WEREWOLF',
  'SEER',
  'WITCH',
  'HUNTER',
  'CUPID',
  'GUARDIAN',
  'LITTLE_GIRL',
  'WISE',
  'ANGEL',
];

/** Night moves per role that is called at night. */
const NIGHT_MOVES: Partial<Record<Role, NightAction['type'][]>> = {
  CUPID: ['LINK_LOVERS'],
  GUARDIAN: ['PROTECT'],
  WEREWOLF: ['KILL'],
  WITCH: ['HEAL', 'KILL'],
  SEER: ['CHECK_ROLE'],
};

export const MIN_ROOM_PLAYERS = 4;

export type {
  RoomInsight,
  RoomSeat,
  WerewolfRoomAction,
  WerewolfRoomState,
} from './werewolfRoomTypes';
import type { RoomSeat, WerewolfRoomAction, WerewolfRoomState } from './werewolfRoomTypes';
import { isHostSender } from '../../../modules/room-game';

export const INITIAL_WEREWOLF_ROOM: WerewolfRoomState = {
  hostId: '',
  narrator: false,
  roster: [],
  game: { ...INITIAL_STATE, enabledRoles: [] },
  seen: [],
  nightOrder: [],
  nightStep: 0,
  votes: {},
  insights: {},
  packPicks: {},
  packEndsAt: null,
  ready: [],
};

/** Seconds the wolves have to agree before the most picked victim dies. */
export const PACK_VOTE_SECONDS = 60;

const sameSeats = (a: RoomSeat[], b: RoomSeat[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id && p.name === b[i].name);
const alive = (game: GameState, id: string) => game.players.some((p) => p.id === id && p.isAlive);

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
  for (const target of Object.values(votes)) tally[target] = (tally[target] ?? 0) + 1;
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

function nightMoveValid(state: WerewolfRoomState, playerId: string, action: NightAction): boolean {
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

/** Night roles of this room game, in calling order. */
function roomNightOrder(game: GameState): Role[] {
  return getNightRolesToAct(game.players, [], game.round, game.nightActionLog).filter(
    (role) => role in NIGHT_MOVES,
  );
}

/** Follows the engine into its next phase: night order, fresh votes, win after the night. */
function settle(state: WerewolfRoomState, before: GamePhase): WerewolfRoomState {
  const game = state.game;
  if (game.phase === before) return state;
  switch (game.phase) {
    case 'DAY': {
      const winner = getWinningFaction(game.players, DEFAULT_ROLES, 'DAY', game.round);
      const day = { ...state, ready: [] };
      return winner ? { ...day, game: { ...game, phase: 'GAME_OVER', winner } } : day;
    }
    case 'VOTING':
      return { ...state, votes: {} };
    case 'NIGHT': {
      const nightOrder = roomNightOrder(game);
      const next = {
        ...state,
        votes: {},
        nightOrder,
        nightStep: 0,
        packPicks: {},
        packEndsAt: null,
      };
      return nightOrder.length > 0 ? next : dawn(next);
    }
    default:
      return state;
  }
}

/** Runs one engine action and follows it into the next phase. */
function step(state: WerewolfRoomState, action: Parameters<typeof gameReducer>[1]) {
  // `gameReducer` writes to its input on NIGHT → DAY; hand it a copy.
  return settle({ ...state, game: gameReducer({ ...state.game }, action) }, state.game.phase);
}

function dawn(state: WerewolfRoomState): WerewolfRoomState {
  return step(state, { type: 'NEXT_PHASE' });
}

function nextNightRole(state: WerewolfRoomState): WerewolfRoomState {
  if (state.game.phase !== 'NIGHT') return state;
  const nightStep = state.nightStep + 1;
  const next = { ...state, nightStep };
  return nightStep >= state.nightOrder.length ? dawn(next) : next;
}

function applyNight(state: WerewolfRoomState, playerId: string, action: NightAction) {
  const role = currentNightRole(state) as Role;
  let next = step(state, { type: 'NIGHT_ACTION', action, role });
  if (action.type === 'CHECK_ROLE') {
    const target = state.game.players.find((p) => p.id === action.targetId);
    const insight = {
      round: state.game.round,
      targetId: action.targetId,
      role: target?.role ?? 'VILLAGER',
    };
    next = {
      ...next,
      insights: { ...next.insights, [playerId]: [...(next.insights[playerId] ?? []), insight] },
    };
  }
  if (role === 'WITCH' && action.type === 'KILL') {
    // The engine leaves the poison unused; a room game spends it.
    const players = next.game.players.map((p) =>
      p.id === playerId ? { ...p, powerState: { ...p.powerState, hasKillPotion: false } } : p,
    );
    next = { ...next, game: { ...next.game, players } };
  }
  return nextNightRole(next);
}

/** Ends the pack vote: kills `target`, or nobody. */
function endPack(state: WerewolfRoomState, target: string | null): WerewolfRoomState {
  const next = { ...state, packPicks: {}, packEndsAt: null };
  return target ? applyNight(next, '', { type: 'KILL', targetId: target }) : nextNightRole(next);
}

/** One wolf's pick; the kill happens once every living wolf picks the same. */
function packPick(state: WerewolfRoomState, playerId: string, target: string | null) {
  const packPicks = { ...state.packPicks, [playerId]: target };
  const picks = nightActorIds(state.game, 'WEREWOLF').map((id) => packPicks[id]);
  const next = { ...state, packPicks };
  if (picks.some((p) => p === undefined) || new Set(picks).size > 1) return next;
  return endPack(next, picks[0] ?? null);
}

/** Time is up (the game device's timer): most picks wins; a tie or no pick kills nobody. */
function closePackVote(state: WerewolfRoomState): WerewolfRoomState {
  if (currentNightRole(state) !== 'WEREWOLF') return state;
  const votes = Object.fromEntries(
    Object.entries(state.packPicks).map(([wolf, target]) => [wolf, target ?? '']),
  );
  return endPack(state, lynchedBy(votes) || null);
}

function startGame(state: WerewolfRoomState, roles: Role[], narrator: boolean) {
  const seats = seatedPlayers(state.roster, state.hostId, narrator);
  if (state.game.phase !== 'SETUP' || seats.length < MIN_ROOM_PLAYERS) return state;
  if (roles.length !== seats.length || !roles.every((r) => ROOM_ROLES.includes(r))) return state;
  if (!roles.some((r) => r === 'WEREWOLF')) return state;
  const players = seats.map((p) => ({
    id: p.id,
    name: p.name,
    role: null,
    isAlive: true,
    needsToAct: false,
    powerState: {},
  }));
  const game = gameReducer(
    { ...INITIAL_WEREWOLF_ROOM.game, players },
    { type: 'START_GAME', roles },
  );
  return {
    ...state,
    narrator,
    game,
    seen: [],
    votes: {},
    insights: {},
    nightOrder: [],
    nightStep: 0,
  };
}

export function werewolfRoomReducer(
  state: WerewolfRoomState,
  action: WerewolfRoomAction,
): WerewolfRoomState {
  const game = state.game;
  switch (action.type) {
    case 'SETUP':
      if (game.phase !== 'SETUP' && state.hostId) return state;
      if (state.hostId === action.hostId && sameSeats(state.roster, action.players)) return state;
      return { ...state, hostId: action.hostId, roster: action.players };
    case 'START':
      return startGame(state, action.roles, action.narrator);
    case 'SEEN': {
      if (game.phase !== 'ROLE_REVEAL' || state.seen.includes(action.playerId)) return state;
      if (!game.players.some((p) => p.id === action.playerId)) return state;
      const next = { ...state, seen: [...state.seen, action.playerId] };
      // Everyone has read their card: the first night falls.
      return next.seen.length >= game.players.length ? step(next, { type: 'NEXT_PHASE' }) : next;
    }
    case 'NIGHT_ACTION': {
      const move = action.action;
      if (!nightMoveValid(state, action.playerId, move)) return state;
      if (currentNightRole(state) === 'WEREWOLF' && move.type === 'KILL')
        return packPick(state, action.playerId, move.targetId);
      return applyNight(state, action.playerId, move);
    }
    case 'NIGHT_SKIP': {
      const role = currentNightRole(state);
      if (!role || !nightActorIds(game, role).includes(action.playerId)) return state;
      return role === 'WEREWOLF' ? packPick(state, action.playerId, null) : nextNightRole(state);
    }
    case 'PACK_TIMER':
      if (currentNightRole(state) !== 'WEREWOLF' || state.packEndsAt !== null) return state;
      return { ...state, packEndsAt: action.at + PACK_VOTE_SECONDS * 1000 };
    case 'END_PACK_VOTE':
      return closePackVote(state);
    case 'READY': {
      // Ready again takes it back; more than half of the living start the vote.
      if (game.phase !== 'DAY' || !alive(game, action.playerId)) return state;
      const ready = state.ready.includes(action.playerId)
        ? state.ready.filter((id) => id !== action.playerId)
        : [...state.ready, action.playerId];
      const next = { ...state, ready };
      const living = game.players.filter((p) => p.isAlive).length;
      return ready.length * 2 > living ? step(next, { type: 'NEXT_PHASE' }) : next;
    }
    case 'VOTE': {
      const { playerId, target } = action;
      if (game.phase !== 'VOTING' || state.votes[playerId] || playerId === target) return state;
      if (!alive(game, playerId) || !alive(game, target)) return state;
      const votes = { ...state.votes, [playerId]: target };
      const next = { ...state, votes };
      if (Object.keys(votes).length < game.players.filter((p) => p.isAlive).length) return next;
      const lynched = lynchedBy(votes);
      return step(next, lynched ? { type: 'KILL_PLAYER', id: lynched } : { type: 'NEXT_PHASE' });
    }
    case 'HUNTER_SHOT':
      if (game.phase !== 'HUNTER_SHOT' || game.pendingHunterIds[0] !== action.playerId)
        return state;
      if (!alive(game, action.targetId)) return state;
      return step(state, { type: 'HUNTER_SHOT', targetId: action.targetId });
    case 'NEW_GAME':
      if (game.phase !== 'GAME_OVER') return state;
      return { ...INITIAL_WEREWOLF_ROOM, hostId: state.hostId, roster: state.roster };
    default:
      return state;
  }
}

/**
 * Host-side rule: players act only for themselves; anyone may start a new game once it is over.
 * Setup and the pack timer come from the game device (the party host) only.
 */
export function werewolfRoomAllows(
  _state: WerewolfRoomState,
  action: WerewolfRoomAction,
  from: string,
  hostId: string,
): boolean {
  if ('playerId' in action) return action.playerId === from;
  if (action.type === 'NEW_GAME') return true;
  return isHostSender(hostId, from);
}
