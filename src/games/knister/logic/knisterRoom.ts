/**
 * Knister with everyone on their own device [ID: GAME-KNISTER-ROOM]
 *
 * Real Knister rules: one roll counts for every player. Each player writes the same sum on their
 * own sheet; the next roll is possible once everybody has placed it. The single-device reducer
 * (`knisterReducer`) does the placing and scoring; this file only adds who still has to place.
 *
 * With own dice (`ownDice`, #2615) nobody rolls in the app: any player enters the sum of the real
 * dice (`SUM`), which then counts like a roll. Until everyone has placed it, it can be corrected.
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
  /** Real dice on the table: sums are entered, not rolled (missing in states of older apps). */
  ownDice?: boolean;
  /** Length of `moveHistory` when the running sum was entered: the moves after it are this round's. */
  roundFrom?: number;
}

export type KnisterRoomAction =
  | { type: 'START'; hostId: string; players: { id: string; name: string }[]; ownDice?: boolean }
  | { type: 'ROLL'; die1: number; die2: number }
  /** `rollCount` and `sum` drop a cell chosen for an earlier roll or sum (older apps send none). */
  | {
      type: 'PLACE';
      row: number;
      col: number;
      playerId: string;
      rollCount?: number;
      sum?: number;
    }
  /** Own dice: the sum on the table, new or corrected; `rollCount` is the one the player saw. */
  | { type: 'SUM'; sum: number; rollCount: number }
  | { type: 'OWN_DICE'; ownDice: boolean }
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

/** A sum entered by hand: it has no dice. */
export const isEnteredSum = (roll: KnisterState['currentRoll']): boolean => roll?.die1 === 0;

/** Own dice: a new sum for everybody, or the right one instead of a mistyped one. */
function enterSum(state: KnisterRoomState, sum: number): KnisterRoomState {
  const roll = { die1: 0, die2: 0, sum };
  if (!state.currentRoll)
    return {
      ...state,
      currentRoll: roll,
      rollCount: state.rollCount + 1,
      rollHistory: [roll, ...state.rollHistory],
      roundFrom: state.moveHistory.length,
    };
  // Rolled in the app before the switch to own dice: that roll is played to the end.
  if (!isEnteredSum(state.currentRoll) || state.currentRoll.sum === sum) return state;
  // Whoever placed the wrong sum gets the cell back and chooses again.
  const from = state.roundFrom ?? state.moveHistory.length;
  const wrong = state.moveHistory.slice(from);
  return {
    ...state,
    currentRoll: roll,
    rollHistory: [roll, ...state.rollHistory.slice(1)],
    moveHistory: state.moveHistory.slice(0, from),
    placed: state.placed.filter((id) => !wrong.some((move) => move.playerId === id)),
    players: state.players.map((p) => {
      const move = wrong.find((m) => m.playerId === p.id);
      if (!move) return p;
      const grid = p.grid.map((cells, row) =>
        cells.map((cell, col) => (row === move.row && col === move.col ? null : cell)),
      );
      return { ...p, grid, isFilled: false };
    }),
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
        ownDice: action.ownDice === true,
        players: action.players.map((p) => ({ ...p, grid: createEmptyGrid(), isFilled: false })),
      };
    case 'NEW_GAME':
      return { ...state, ...knisterReducer(state, { type: 'NEW_GAME' }), placed: [] };
    case 'ROLL': {
      if (state.isGameOver || state.currentRoll || state.players.length === 0) return state;
      if (state.ownDice) return state;
      const isDie = (d: number) => Number.isInteger(d) && d >= 1 && d <= 6;
      if (!isDie(action.die1) || !isDie(action.die2)) return state;
      return { ...state, ...knisterReducer(state, { ...action, type: 'ROLL_DICE' }) };
    }
    case 'SUM': {
      const { sum, rollCount } = action;
      // A sum for a round that is over, or a second one for the same throw, does not count.
      if (!state.ownDice || state.isGameOver || rollCount !== state.rollCount) return state;
      if (!Number.isInteger(sum) || sum < 2 || sum > 12 || state.players.length === 0) return state;
      return enterSum(state, sum);
    }
    case 'OWN_DICE': {
      const ownDice = action.ownDice === true;
      if (ownDice === !!state.ownDice) return state;
      // A roll or sum nobody has placed yet goes; otherwise the round is played to the end.
      const unused = state.currentRoll && state.placed.length === 0;
      return {
        ...state,
        ownDice,
        ...(unused && {
          currentRoll: null,
          rollCount: state.rollCount - 1,
          rollHistory: state.rollHistory.slice(1),
        }),
      };
    }
    case 'PLACE': {
      if (action.rollCount !== undefined && action.rollCount !== state.rollCount) return state;
      const roll = state.currentRoll;
      if (!roll || state.isGameOver || state.placed.includes(action.playerId)) return state;
      if (action.sum !== undefined && action.sum !== roll.sum) return state;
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
  if (action.type === 'START' || action.type === 'NEW_GAME' || action.type === 'OWN_DICE')
    return isHostOrUnclaimed(state.hostId, from);
  return state.players.some((p) => p.id === from);
}
