/**
 * One table of a scripted card game: players, seats and the script's state [ID: LOGIC-TABLETOP-SCRIPT-SESSION]
 *
 * Pure reducer, run by the host (party room) or locally (one device). Random results come from
 * the seed chosen at `START` and the number of moves so far, so the same actions give the same
 * table on every run.
 */
import { seededRng, type Rng } from '../../logic/rng';
import { getScript } from './scriptRegistry';
import {
  resolveOptions,
  type ScriptMove,
  type ScriptOptions,
  type ScriptView,
} from './scriptTypes';
import { skipCandidates } from './skipMoves';

export interface SessionPlayer {
  id: string;
  name: string;
}

export interface SessionState {
  scriptId: string;
  /** Seat order; empty until the game was started. */
  players: SessionPlayer[];
  seed: number;
  /** Accepted moves so far. */
  step: number;
  game: unknown | null;
  /** Table settings of the running match (missing in sessions saved before they existed). */
  options?: ScriptOptions;
  /**
   * Who may see a player's hand and play for them in this match, by helped player id. Only the
   * helped player sets it, on their own device; a new match starts without help.
   */
  helpers?: SessionHelpers;
}

/** The chosen helper; the name travels along so every table (the TV too) can show it. */
interface SessionHelper {
  id: string;
  name: string;
}

/** Helper by helped player id. */
export type SessionHelpers = Record<string, SessionHelper>;

export type SessionAction =
  | {
      type: 'START';
      scriptId: string;
      players: SessionPlayer[];
      seed: number;
      options?: ScriptOptions;
    }
  | { type: 'MOVE'; seat: number; move: ScriptMove }
  /** The host: one decision for the seat of an away player (`skipMoves.ts`). */
  | { type: 'SKIP'; seat: number }
  /** The seated `playerId` lets one person help them; `null` takes it back. */
  | { type: 'HELP'; playerId: string; helper: SessionHelper | null }
  /** New table settings for the running match (host only). */
  | { type: 'OPTIONS'; options: ScriptOptions }
  /** Back to the setup (new players, other seats). */
  | { type: 'END' };

export const emptySession = (scriptId: string): SessionState => ({
  scriptId,
  players: [],
  seed: 0,
  step: 0,
  game: null,
});

const rngFor = (seed: number, step: number): Rng =>
  seededRng((seed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0);

/** What a skip plays for `seat`: one decision, chosen from that seat's own view. */
export function skipMoveFor(state: SessionState, seat: number): ScriptMove | null {
  const script = getScript(state.scriptId);
  const view = sessionView(state, seat);
  if (!script || !view?.active.includes(seat)) return null;
  const own = script.skipMove?.(state.game, seat);
  const moves = own ? [own, ...skipCandidates(view)] : skipCandidates(view);
  return moves.find((m) => moveAllowed(state, seat, m)) ?? null;
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'START': {
      const script = getScript(action.scriptId);
      const count = action.players.length;
      if (!script || count < script.minPlayers || count > script.maxPlayers) return state;
      const options = resolveOptions(script.options, action.options);
      return {
        scriptId: action.scriptId,
        players: action.players,
        seed: action.seed,
        step: 0,
        game: script.start(count, rngFor(action.seed, -1), options),
        options,
      };
    }
    case 'MOVE': {
      const script = getScript(state.scriptId);
      if (!script || state.game === null || !state.players[action.seat]) return state;
      const game = script.move(
        state.game,
        action.seat,
        action.move,
        rngFor(state.seed, state.step),
      );
      return game === state.game ? state : { ...state, game, step: state.step + 1 };
    }
    case 'SKIP': {
      const { seat } = action;
      const move = skipMoveFor(state, seat);
      return move ? sessionReducer(state, { type: 'MOVE', seat, move }) : state;
    }
    case 'HELP': {
      const { playerId, helper } = action;
      if (state.game === null || !state.players.some((p) => p.id === playerId)) return state;
      const current = state.helpers?.[playerId]?.id ?? null;
      if (helper?.id === playerId || current === (helper?.id ?? null)) return state;
      const helpers = { ...state.helpers };
      if (helper) helpers[playerId] = { id: helper.id, name: helper.name };
      else delete helpers[playerId];
      return { ...state, helpers };
    }
    case 'OPTIONS': {
      const script = getScript(state.scriptId);
      if (!script || state.game === null) return state;
      const options = resolveOptions(script.options, action.options);
      const game = script.configure ? script.configure(state.game, options) : state.game;
      // A new step, so every device gets a fresh packet.
      return { ...state, game, options, step: state.step + 1 };
    }
    case 'END':
      return state.game === null ? state : emptySession(state.scriptId);
  }
}

/**
 * The host may run the table; a player moves for the own seat, and a helper for the seat of the
 * player who asked for help. A help grant is the helped player's alone: not even the host's.
 */
export function sessionAllows(
  state: SessionState,
  action: SessionAction,
  from: string,
  hostId: string,
): boolean {
  if (action.type === 'HELP') return action.playerId === from;
  if (from === hostId) return true;
  if (action.type !== 'MOVE') return false;
  const owner = state.players[action.seat]?.id;
  return owner !== undefined && (owner === from || state.helpers?.[owner]?.id === from);
}

/** Whether `move` would be accepted now (the script is pure, so trying it is free). */
export function moveAllowed(state: SessionState, seat: number, move: ScriptMove): boolean {
  const script = getScript(state.scriptId);
  if (!script || state.game === null) return false;
  return script.move(state.game, seat, move, rngFor(state.seed, state.step)) !== state.game;
}

export function sessionView(state: SessionState, viewer: number | null): ScriptView | null {
  const script = getScript(state.scriptId);
  return script && state.game !== null ? script.view(state.game, viewer) : null;
}

/** Players that fit the game: the first `maxPlayers`, or `null` when too few. */
export function seatPlayers(scriptId: string, players: SessionPlayer[]): SessionPlayer[] | null {
  const script = getScript(scriptId);
  if (!script || players.length < script.minPlayers) return null;
  return players.slice(0, script.maxPlayers);
}
