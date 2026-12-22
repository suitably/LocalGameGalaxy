/**
 * Kniffel with everyone on their own device [ID: GAME-KNIFFEL-ROOM]
 *
 * The turn order and scoring are the single-device reducer's (`kniffelReducer`); the room adds
 * who may act: only the player whose turn it is rolls, holds and scores, only the host deals.
 * Every device shows the shared dice and the whole score sheet (its own column highlighted).
 */
import {
  createEmptyScores,
  kniffelReducer,
  INITIAL_KNIFFEL_STATE,
  checkGameOver,
} from './kniffelReducer';
import { calculateKniffel, evaluatePossibleScores } from './kniffelScoring';
import type { KniffelCategory, KniffelRules, KniffelState } from './types';
import { isHostOrUnclaimed, isHostSender } from '../../../modules/room-game';

export interface KniffelRoomState extends KniffelState {
  /** Party host's player id; only the host starts or restarts. */
  hostId: string;
  /** Scoring rules chosen by the host at the start (missing in older states: `kniffel`). */
  rules?: KniffelRules;
}

export type KniffelRoomAction =
  | {
      type: 'START';
      hostId: string;
      players: { id: string; name: string }[];
      rules?: KniffelRules;
    }
  | { type: 'ROLL'; dice: number[] }
  | { type: 'HOLD'; index: number }
  | { type: 'SCORE'; category: KniffelCategory; score: number }
  | { type: 'NEW_GAME' }
  /** The host: an away player passes their turn without scoring. */
  | { type: 'SKIP'; playerId: string }
  | { type: 'RULES'; rules: KniffelRules };

export const INITIAL_KNIFFEL_ROOM: KniffelRoomState = {
  ...INITIAL_KNIFFEL_STATE,
  players: [],
  hostId: '',
};

const isDie = (n: number) => Number.isInteger(n) && n >= 1 && n <= 6;

/** The next seat after `from` that still has a box to fill. */
function openPlayerAfter(state: KniffelRoomState, from: number): number {
  const count = state.players.length;
  for (let step = 1; step <= count; step++) {
    const index = (from + step) % count;
    if (!checkGameOver([state.players[index]])) return index;
  }
  return from;
}

export function kniffelRoomReducer(
  state: KniffelRoomState,
  action: KniffelRoomAction,
): KniffelRoomState {
  switch (action.type) {
    case 'START':
      return {
        ...INITIAL_KNIFFEL_ROOM,
        hostId: action.hostId,
        rules: action.rules ?? 'kniffel',
        players: action.players.map(({ id, name }) => ({ id, name, scores: createEmptyScores() })),
      };
    case 'NEW_GAME':
      return { ...state, ...kniffelReducer(state, { type: 'NEW_GAME' }) };
    case 'RULES':
      // Only before the first score or after the game: rules never change a running sheet.
      if (
        !rulesChangeable(state) ||
        (action.rules !== 'kniffel' && action.rules !== 'international')
      )
        return state;
      return state.rules === action.rules ? state : { ...state, rules: action.rules };
    case 'ROLL': {
      if (state.isGameOver || action.dice.length !== 5 || !action.dice.every(isDie)) return state;
      // Held dice stay as they are, whatever the sender rolled.
      const dice = action.dice.map((d, i) => (state.heldDice[i] ? state.dice[i] : d));
      return { ...state, ...kniffelReducer(state, { type: 'ROLL_DICE', dice }) };
    }
    case 'HOLD':
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > 4) return state;
      return {
        ...state,
        ...kniffelReducer(state, { type: 'TOGGLE_HOLD_DIE', index: action.index }),
      };
    case 'SCORE': {
      if (state.isGameOver || state.rollCount === 0) return state;
      const scores = state.players[state.activePlayerIndex]?.scores;
      // A category is written once (the bonus counts up instead).
      if (!scores || (action.category !== 'kniffel_bonus' && scores[action.category] !== null))
        return state;
      if (
        action.category === 'kniffel_bonus' &&
        (!(scores.kniffel != null && scores.kniffel > 0) || calculateKniffel(state.dice) === 0)
      )
        return state;
      if (action.category !== 'kniffel_bonus') {
        // The score must be what the dice give under the room's rules; 0 is a strike.
        const possible = evaluatePossibleScores(state.dice, state.rules, scores)[action.category];
        if (possible === undefined || (action.score !== possible && action.score !== 0))
          return state;
      }
      const next = { ...state, ...kniffelReducer(state, { ...action, type: 'SCORE_CATEGORY' }) };
      // A skipped turn leaves boxes open: players who have none left do not get the next turn.
      if (next.isGameOver || action.category === 'kniffel_bonus') return next;
      if (!checkGameOver([next.players[next.activePlayerIndex]])) return next;
      return { ...next, activePlayerIndex: openPlayerAfter(next, state.activePlayerIndex) };
    }
    case 'SKIP': {
      const current = state.activePlayerIndex;
      if (state.isGameOver || state.players[current]?.id !== action.playerId) return state;
      // With nobody else left to score, the game ends; open boxes count nothing.
      const others = state.players.filter((_, i) => i !== current);
      if (checkGameOver(others)) return { ...state, isGameOver: true };
      return {
        ...state,
        activePlayerIndex: openPlayerAfter(state, current),
        dice: [1, 2, 3, 4, 5],
        heldDice: [false, false, false, false, false],
        rollCount: 0,
        bonusTaken: false,
      };
    }
    default:
      return state;
  }
}

/** Boxes written on all sheets; it grows with every scored turn. */
export const filledBoxes = (players: KniffelRoomState['players']): number =>
  players.reduce((n, p) => n + Object.values(p.scores).filter((v) => v !== null).length, 0);

/** Whether the host may still switch the rules (no score written yet, or the game is over). */
export const rulesChangeable = (state: KniffelRoomState): boolean =>
  state.isGameOver || state.players.every((p) => Object.values(p.scores).every((v) => v === null));

/** Host-side rule: only the player whose turn it is plays; only the host starts or restarts. */
export function kniffelRoomAllows(
  state: KniffelRoomState,
  action: KniffelRoomAction,
  from: string,
): boolean {
  if (action.type === 'START' || action.type === 'NEW_GAME' || action.type === 'RULES')
    return isHostOrUnclaimed(state.hostId, from);
  if (action.type === 'SKIP') return isHostSender(state.hostId, from);
  return state.players[state.activePlayerIndex]?.id === from;
}
