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
 * `narrator` it has no role at all (a TV or a game master). The host can skip whoever the room
 * waits for, so one lost phone does not end the game.
 */
import { DEFAULT_ROLES } from './defaultRoles';
import { MIN_PLAYERS } from './setupRules';
import { gameReducer } from './gameReducer';
import { getNightRolesToAct } from './nightRoles';
import { witchTurnGoesOn } from './witch';
import {
  INITIAL_STATE,
  type GamePhase,
  type GameState,
  type NightAction,
  type Role,
} from './types';
import { getDeathCascade, getWinningFaction } from './utils';
import {
  NIGHT_MOVES,
  ROOM_ROLES,
  alive,
  currentNightRole,
  lynchedBy,
  nightActorIds,
  nightMoveValid,
  seatedPlayers,
  waitingIds,
} from './werewolfRoomRules';

export {
  ROOM_ROLES,
  currentNightRole,
  lynchedBy,
  nightActorIds,
  seatedPlayers,
  tallyRoomVotes,
  waitingIds,
} from './werewolfRoomRules';
export type {
  RoomInsight,
  RoomNews,
  RoomSeat,
  WerewolfRoomAction,
  WerewolfRoomState,
} from './werewolfRoomTypes';
import type { RoomSeat, WerewolfRoomAction, WerewolfRoomState } from './werewolfRoomTypes';
import { isHostSender } from '../../../modules/room-game';

export const MIN_ROOM_PLAYERS = MIN_PLAYERS;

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
  news: [],
};

/** Seconds the wolves have to agree before the most picked victim dies. */
export const PACK_VOTE_SECONDS = 60;

const sameSeats = (a: RoomSeat[], b: RoomSeat[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id && p.name === b[i].name);

/** Night roles of this room game, in calling order. */
function roomNightOrder(game: GameState): Role[] {
  return getNightRolesToAct(game.players, [], game.round, game.nightActionLog).filter(
    (role) => role in NIGHT_MOVES,
  );
}

/** Follows the engine into its next phase: night order, fresh votes, win after the night. */
function settle(settled: WerewolfRoomState, before: GamePhase): WerewolfRoomState {
  const game = settled.game;
  if (game.phase === before) return settled;
  // Yesterday's vote is old news once the night is over
  const state = before === 'NIGHT' ? { ...settled, news: [] } : settled;
  switch (game.phase) {
    case 'DAY': {
      const winner = getWinningFaction(game.players, DEFAULT_ROLES, 'DAY', game.round);
      const day = { ...state, ready: [] };
      return winner ? { ...day, game: { ...game, phase: 'GAME_OVER', winner } } : day;
    }
    case 'VOTING':
      return { ...state, votes: {}, news: [] };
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
  if (role === 'WITCH' && witchTurnGoesOn(state.game.players, action)) return next;
  return nextNightRole(next);
}

const NOBODY_PICK = '-';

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
  // "Nobody" is a pick too; the placeholder keeps it from being dropped as an empty vote.
  const votes = Object.fromEntries(
    Object.entries(state.packPicks).map(([wolf, target]) => [wolf, target ?? NOBODY_PICK]),
  );
  const target = lynchedBy(votes);
  return endPack(state, target === NOBODY_PICK ? null : target);
}

/** Counts a role card as read; with the last one the first night falls. */
function markSeen(state: WerewolfRoomState, playerId: string): WerewolfRoomState {
  const next = { ...state, seen: [...state.seen, playerId] };
  return next.seen.length >= state.game.players.length ? step(next, { type: 'NEXT_PHASE' }) : next;
}

/** More than half of the living being ready starts the vote. */
function withReady(state: WerewolfRoomState, ready: string[]): WerewolfRoomState {
  const next = { ...state, ready };
  const living = state.game.players.filter((p) => p.isAlive).length;
  return ready.length * 2 > living ? step(next, { type: 'NEXT_PHASE' }) : next;
}

/** The target and the lovers who die with it. */
const deathsOf = (state: WerewolfRoomState, target: string | null): string[] =>
  target ? getDeathCascade([target], state.game.players) : [];

/** The hunter shoots (empty: does not), and everybody hears about it. */
function shoot(state: WerewolfRoomState, targetId: string): WerewolfRoomState {
  const [hunter] = state.game.pendingHunterIds;
  const shot = { type: 'SHOT' as const, hunter, deaths: deathsOf(state, targetId) };
  return step({ ...state, news: [...state.news, shot] }, { type: 'HUNTER_SHOT', targetId });
}

/** Records a vote (empty: skipped); once all living are in, the village decides. */
function withVote(state: WerewolfRoomState, voter: string, target: string): WerewolfRoomState {
  const votes = { ...state.votes, [voter]: target };
  const next = { ...state, votes };
  if (Object.keys(votes).length < state.game.players.filter((p) => p.isAlive).length) return next;
  const lynched = lynchedBy(votes);
  const news = [{ type: 'VOTE' as const, deaths: deathsOf(state, lynched) }];
  return step(
    { ...next, news },
    lynched ? { type: 'KILL_PLAYER', id: lynched } : { type: 'NEXT_PHASE' },
  );
}

/** The host skips what the room waits for (`SKIP_PLAYER`). */
function skip(state: WerewolfRoomState, target?: string): WerewolfRoomState {
  const { phase } = state.game;
  if (phase === 'NIGHT' || phase === 'HUNTER_SHOT') {
    // A target means the host tapped a name by day and the room has moved on since.
    if (target !== undefined) return state;
    if (phase === 'HUNTER_SHOT') return shoot(state, '');
    // The pack keeps the picks already made.
    return currentNightRole(state) === 'WEREWOLF' ? closePackVote(state) : nextNightRole(state);
  }
  if (target === undefined || !waitingIds(state).includes(target)) return state;
  if (phase === 'ROLE_REVEAL') return markSeen(state, target);
  if (phase === 'DAY') return withReady(state, [...state.ready, target]);
  return withVote(state, target, '');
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
      return markSeen(state, action.playerId);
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
      return withReady(state, ready);
    }
    case 'VOTE': {
      const { playerId, target } = action;
      if (game.phase !== 'VOTING' || state.votes[playerId] || playerId === target) return state;
      if (!alive(game, playerId) || !alive(game, target)) return state;
      return withVote(state, playerId, target);
    }
    case 'HUNTER_SHOT':
      if (game.phase !== 'HUNTER_SHOT' || game.pendingHunterIds[0] !== action.playerId)
        return state;
      if (!alive(game, action.targetId)) return state;
      return shoot(state, action.targetId);
    case 'SKIP_PLAYER':
      return skip(state, action.target);
    case 'NEW_GAME':
      if (game.phase !== 'GAME_OVER') return state;
      return { ...INITIAL_WEREWOLF_ROOM, hostId: state.hostId, roster: state.roster };
    default:
      return state;
  }
}

/**
 * Host-side rule: players act only for themselves; anyone may start a new game once it is over.
 * Setup, the pack timer and skipping come from the game device (the party host) only.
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
