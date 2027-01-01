/**
 * Kniffel with everyone on their own device [ID: GAME-KNIFFEL-ROOM]
 *
 * The turn order and scoring are the single-device reducer's (`kniffelReducer`); the room adds
 * who may act: only the player whose turn it is rolls, holds and scores, only the host deals.
 * A move names the table it was made on (`tableNo`): one that arrives after the next throw or turn is
 * dropped, because the player had not seen those dice.
 * Every device shows the shared dice and the whole score sheet (its own column highlighted).
 *
 * With own dice (`ownDice`, #2615) the active player rolls real dice and only enters the score. The
 * app cannot check it against dice, so the entry can be taken back (`UNDO`) until the next one, and
 * a filled box of the own column can be corrected on the own turn.
 */
import {
  createEmptyScores,
  kniffelReducer,
  INITIAL_KNIFFEL_STATE,
  checkGameOver,
  openPlayerAfter,
} from './kniffelReducer';
import { calculateKniffel, evaluatePossibleScores, manualScores } from './kniffelScoring';
import type { KniffelCategory, KniffelRules, KniffelState } from './types';
import { isHostOrUnclaimed, isHostSender } from '../../../modules/room-game';

export interface KniffelRoomState extends KniffelState {
  /** Party host's player id; only the host starts or restarts. */
  hostId: string;
  /** Scoring rules chosen by the host at the start (missing in older states: `kniffel`). */
  rules?: KniffelRules;
  /** Counts throws, turns and games, never back (missing in states of older apps). */
  tableNo?: number;
  /** Real dice on the table: scores are entered by hand (missing in states of older apps). */
  ownDice?: boolean;
}

/** The `tableNo` the player saw; older apps send none, their moves count for any table. */
interface OnTable {
  tableNo?: number;
}

export type KniffelRoomAction =
  | {
      type: 'START';
      hostId: string;
      players: { id: string; name: string }[];
      rules?: KniffelRules;
      ownDice?: boolean;
    }
  | ({ type: 'ROLL'; dice: number[] } & OnTable)
  | ({ type: 'HOLD'; index: number } & OnTable)
  | ({ type: 'SCORE'; category: KniffelCategory; score: number } & OnTable)
  | { type: 'NEW_GAME' }
  /** The host: an away player passes their turn without scoring. */
  | { type: 'SKIP'; playerId: string }
  | { type: 'RULES'; rules: KniffelRules }
  | { type: 'OWN_DICE'; ownDice: boolean }
  /** Own dice: takes back the last entry. */
  | ({ type: 'UNDO' } & OnTable);

export const INITIAL_KNIFFEL_ROOM: KniffelRoomState = {
  ...INITIAL_KNIFFEL_STATE,
  players: [],
  hostId: '',
};

const isStale = (state: KniffelRoomState, { tableNo }: OnTable) =>
  tableNo !== undefined && tableNo !== state.tableNo;

/** The state after a throw or a turn: moves made before it no longer count. */
const newTable = (state: KniffelRoomState, changed: Partial<KniffelRoomState>) => ({
  ...state,
  ...changed,
  tableNo: (state.tableNo ?? 0) + 1,
});

/** Own dice: a score as written on paper. Nobody rolled in the app, so any possible score counts. */
function enterScore(
  state: KniffelRoomState,
  { category, score }: { category: KniffelCategory; score: number },
): KniffelRoomState {
  const player = state.players[state.activePlayerIndex];
  if (!player || state.isGameOver) return state;
  if (category === 'kniffel_bonus') {
    if (!player.scores.kniffel) return state;
  } else if (!manualScores(category).includes(score)) return state;
  else if (player.scores[category] !== null) {
    // A filled box is corrected; the turn still has its own entry to make.
    const scores = { ...player.scores, [category]: score };
    return newTable(state, {
      players: state.players.map((p) => (p === player ? { ...p, scores } : p)),
    });
  }
  const scored = kniffelReducer(state, { type: 'SCORE_CATEGORY', category, score });
  return scored === state ? state : newTable(state, scored);
}

/** Own dice: who made the entry that can be taken back. */
export const undoableBy = (state: KniffelRoomState): string | null => {
  const last = state.moveHistory[state.moveHistory.length - 1];
  return (state.ownDice && last && state.players[last.playerIndex]?.id) || null;
};

/** No throw on the table: the turn starts anew. */
const NO_THROW = {
  dice: [1, 2, 3, 4, 5],
  heldDice: [false, false, false, false, false],
  rollCount: 0,
  bonusTaken: false,
};

const isDie = (n: number) => Number.isInteger(n) && n >= 1 && n <= 6;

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
        ownDice: action.ownDice === true,
        tableNo: 0,
        players: action.players.map(({ id, name }) => ({ id, name, scores: createEmptyScores() })),
      };
    case 'NEW_GAME':
      return newTable(state, kniffelReducer(state, { type: 'NEW_GAME' }));
    case 'RULES':
      // Only before the first score or after the game: rules never change a running sheet.
      if (
        !rulesChangeable(state) ||
        (action.rules !== 'kniffel' && action.rules !== 'international')
      )
        return state;
      return state.rules === action.rules ? state : { ...state, rules: action.rules };
    case 'OWN_DICE': {
      const ownDice = action.ownDice === true;
      if (ownDice === !!state.ownDice) return state;
      // The throw on the table goes, and entries made with the other dice are no longer taken back.
      return newTable(state, { ...NO_THROW, ownDice, moveHistory: [] });
    }
    case 'UNDO':
      if (isStale(state, action) || !undoableBy(state)) return state;
      return newTable(state, kniffelReducer(state, { type: 'UNDO_MOVE' }));
    // With own dice only a device with an older app rolls; its score is then checked as an entry.
    case 'ROLL': {
      if (isStale(state, action)) return state;
      if (state.isGameOver || action.dice.length !== 5 || !action.dice.every(isDie)) return state;
      // Held dice stay as they are, whatever the sender rolled.
      const dice = action.dice.map((d, i) => (state.heldDice[i] ? state.dice[i] : d));
      const rolled = kniffelReducer(state, { type: 'ROLL_DICE', dice });
      return rolled === state ? state : newTable(state, rolled);
    }
    case 'HOLD':
      if (isStale(state, action)) return state;
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > 4) return state;
      return {
        ...state,
        ...kniffelReducer(state, { type: 'TOGGLE_HOLD_DIE', index: action.index }),
      };
    case 'SCORE': {
      if (isStale(state, action)) return state;
      if (state.ownDice) return enterScore(state, action);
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
      const { category, score } = action;
      const scored = kniffelReducer(state, { type: 'SCORE_CATEGORY', category, score });
      if (scored === state) return state;
      // The bonus keeps the dice on the table: they must still fill a box.
      return category === 'kniffel_bonus' ? { ...state, ...scored } : newTable(state, scored);
    }
    case 'SKIP': {
      const current = state.activePlayerIndex;
      if (state.isGameOver || state.players[current]?.id !== action.playerId) return state;
      // With nobody else left to score, the game ends; open boxes count nothing.
      const others = state.players.filter((_, i) => i !== current);
      if (checkGameOver(others)) return { ...state, isGameOver: true };
      return newTable(state, {
        activePlayerIndex: openPlayerAfter(state.players, current),
        ...NO_THROW,
      });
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
  if (
    action.type === 'START' ||
    action.type === 'NEW_GAME' ||
    action.type === 'RULES' ||
    action.type === 'OWN_DICE'
  )
    return isHostOrUnclaimed(state.hostId, from);
  if (action.type === 'UNDO') return undoableBy(state) === from;
  if (action.type === 'SKIP') return isHostSender(state.hostId, from);
  return state.players[state.activePlayerIndex]?.id === from;
}
