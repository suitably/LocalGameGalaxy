/**
 * Knister with everyone on their own device [ID: GAME-KNISTER-ROOM]
 *
 * Real Knister rules: one roll counts for every player. Each player writes the same sum on their
 * own sheet; the next roll is possible once everybody has placed it. The single-device reducer
 * (`knisterReducer`) does the placing and scoring; this file only adds who still has to place.
 */
import { createEmptyGrid } from './knisterScoring';
import { knisterReducer, INITIAL_KNISTER_STATE } from './knisterReducer';
import type { KnisterState } from './types';
import { isHostOrUnclaimed, isHostSender } from '../../../modules/room-game';

export interface KnisterRoomState extends KnisterState {
  /** Players who already placed the current roll. */
  placed: string[];
  /** Party host's player id; only the host starts or restarts. */
  hostId: string;
}

export type KnisterRoomAction =
  | { type: 'START'; hostId: string; players: { id: string; name: string }[] }
  | { type: 'ROLL'; die1: number; die2: number }
  /** `rollCount` drops a sum chosen for an earlier roll (older apps send none). */
  | { type: 'PLACE'; row: number; col: number; playerId: string; rollCount?: number }
  | { type: 'NEW_GAME' }
  /** The host: an away player misses the current roll. */
  | { type: 'SKIP'; playerId: string };

export const INITIAL_KNISTER_ROOM: KnisterRoomState = {
  ...INITIAL_KNISTER_STATE,
  players: [],
  placed: [],
  hostId: '',
};

const MAX_ROLLS = 25;

/** Takes who is done with the roll; the next roll is free once everybody is. */
function afterTurn(state: KnisterRoomState, placed: string[]): KnisterRoomState {
  const everyone = state.players.every((p) => placed.includes(p.id));
  const allFilled = state.players.every((p) => p.isFilled);
  return {
    ...state,
    currentRoll: everyone ? null : state.currentRoll,
    placed: everyone ? [] : placed,
    isGameOver: allFilled || (everyone && state.rollCount >= MAX_ROLLS),
  };
}

export function knisterRoomReducer(
  state: KnisterRoomState,
  action: KnisterRoomAction,
): KnisterRoomState {
  switch (action.type) {
    case 'START':
      return {
        ...INITIAL_KNISTER_ROOM,
        hostId: action.hostId,
        players: action.players.map((p) => ({ ...p, grid: createEmptyGrid(), isFilled: false })),
      };
    case 'NEW_GAME':
      return { ...state, ...knisterReducer(state, { type: 'NEW_GAME' }), placed: [] };
    case 'ROLL': {
      if (state.isGameOver || state.currentRoll || state.players.length === 0) return state;
      const isDie = (d: number) => Number.isInteger(d) && d >= 1 && d <= 6;
      if (!isDie(action.die1) || !isDie(action.die2)) return state;
      return { ...state, ...knisterReducer(state, { ...action, type: 'ROLL_DICE' }) };
    }
    case 'PLACE': {
      if (action.rollCount !== undefined && action.rollCount !== state.rollCount) return state;
      const roll = state.currentRoll;
      if (!roll || state.isGameOver || state.placed.includes(action.playerId)) return state;
      // Only the roll sum is written; a message cannot bring its own value.
      const { row, col, playerId } = action;
      const next = knisterReducer(state, { type: 'PLACE_NUMBER', row, col, playerId });
      if (next === state) return state;
      return afterTurn({ ...state, ...next, currentRoll: roll }, [...state.placed, playerId]);
    }
    case 'SKIP': {
      const { playerId } = action;
      if (!state.currentRoll || state.isGameOver || state.placed.includes(playerId)) return state;
      if (!state.players.some((p) => p.id === playerId)) return state;
      return afterTurn(state, [...state.placed, playerId]);
    }
    default:
      return state;
  }
}

/** Host-side rule: players place only on their own sheet; only the host starts or restarts. */
export function knisterRoomAllows(
  state: KnisterRoomState,
  action: KnisterRoomAction,
  from: string,
): boolean {
  if (action.type === 'PLACE') return action.playerId === from;
  if (action.type === 'SKIP') return isHostSender(state.hostId, from);
  if (action.type === 'START' || action.type === 'NEW_GAME')
    return isHostOrUnclaimed(state.hostId, from);
  return state.players.some((p) => p.id === from);
}
