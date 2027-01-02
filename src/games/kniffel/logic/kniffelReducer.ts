import type { KniffelAction, KniffelState, KniffelPlayer, KniffelScores } from './types';
import { generateUUID } from '../../../lib/uuid';
import { defaultPlayerName } from '../../../lib/defaultPlayerName';

export const createEmptyScores = (): KniffelScores => ({
  ones: null,
  twos: null,
  threes: null,
  fours: null,
  fives: null,
  sixes: null,
  three_of_a_kind: null,
  four_of_a_kind: null,
  full_house: null,
  small_straight: null,
  large_straight: null,
  kniffel: null,
  chance: null,
  kniffel_bonus: null,
});

export const INITIAL_KNIFFEL_STATE: KniffelState = {
  players: [
    { id: generateUUID(), name: defaultPlayerName(1), scores: createEmptyScores() },
    { id: generateUUID(), name: defaultPlayerName(2), scores: createEmptyScores() },
  ],
  activePlayerIndex: 0,
  dice: [1, 2, 3, 4, 5], // Initial display state
  heldDice: [false, false, false, false, false],
  rollCount: 0,
  isGameOver: false,
  moveHistory: [],
};

export const checkGameOver = (players: KniffelPlayer[]): boolean => {
  return players.every((p) => {
    const s = p.scores;
    // kniffel_bonus is optional, don't require it
    const requiredKeys: (keyof KniffelScores)[] = [
      'ones',
      'twos',
      'threes',
      'fours',
      'fives',
      'sixes',
      'three_of_a_kind',
      'four_of_a_kind',
      'full_house',
      'small_straight',
      'large_straight',
      'kniffel',
      'chance',
    ];
    return requiredKeys.every((k) => s[k] !== null);
  });
};

/** The next seat after `from` that still has a box to fill (`from` itself when nobody else has). */
export function openPlayerAfter(players: KniffelPlayer[], from: number): number {
  for (let step = 1; step <= players.length; step++) {
    const index = (from + step) % players.length;
    if (!checkGameOver([players[index]])) return index;
  }
  return from;
}

/**
 * Whose turn it is after a filled box was corrected: a correction is no entry of a turn, so it is
 * the turn after the last real entry. That is the active player, unless somebody was switched back
 * to (`SWITCH_PLAYER`) only for the correction.
 */
function turnAfterCorrection(state: KniffelState, players: KniffelPlayer[]): number {
  const entry = state.moveHistory
    .filter((move) => move.category !== 'kniffel_bonus' && move.previousScore === null)
    .at(-1);
  return entry ? openPlayerAfter(players, entry.playerIndex) : state.activePlayerIndex;
}

export function kniffelReducer(state: KniffelState, action: KniffelAction): KniffelState {
  switch (action.type) {
    case 'ROLL_DICE': {
      if (state.rollCount >= 3 || isBonusTaken(state)) return state;
      return {
        ...state,
        bonusTaken: false,
        dice: action.dice,
        rollCount: state.rollCount + 1,
      };
    }

    case 'TOGGLE_HOLD_DIE': {
      if (state.rollCount === 0 || state.rollCount >= 3 || isBonusTaken(state)) return state;
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > 4) return state;
      const newHeld = [...state.heldDice];
      newHeld[action.index] = !newHeld[action.index];
      return { ...state, heldDice: newHeld };
    }

    case 'SCORE_CATEGORY': {
      // Removed rollCount === 0 check to allow manual entry
      const currentPlayer = state.players[state.activePlayerIndex];
      if (!currentPlayer) return state;
      const isBonus = action.category === 'kniffel_bonus';
      // The bonus is paid once per turn (a manual entry without a roll may repeat).
      const bonusTaken = isBonusTaken(state);
      if (isBonus && bonusTaken) return state;

      let newScoreValue: number;
      const previousScore = currentPlayer.scores[action.category];

      if (isBonus) {
        // Kniffel bonus is special, it increments
        newScoreValue = (previousScore || 0) + 1;
      } else {
        // A filled box can be corrected by hand (real dice), but a roll fills an empty one.
        if (state.rollCount > 0 && previousScore !== null) return state;
        newScoreValue = action.score;
      }

      const newPlayers = [...state.players];
      newPlayers[state.activePlayerIndex] = {
        ...currentPlayer,
        scores: {
          ...currentPlayer.scores,
          [action.category]: newScoreValue,
        },
      };

      const isOver = checkGameOver(newPlayers);

      // Auto-switch to the next player with an open box if game isn't over, unless it was just a
      // bonus points addition or a correction
      let nextPlayerIndex = state.activePlayerIndex;
      if (!isOver && !isBonus) {
        nextPlayerIndex =
          previousScore === null
            ? openPlayerAfter(newPlayers, state.activePlayerIndex)
            : turnAfterCorrection(state, newPlayers);
      }

      return {
        ...state,
        players: newPlayers,
        activePlayerIndex: nextPlayerIndex,
        // A bonus keeps the roll: the same dice must still fill a box.
        dice: isBonus ? state.dice : [1, 2, 3, 4, 5],
        heldDice: isBonus ? state.heldDice : [false, false, false, false, false],
        rollCount: isBonus ? state.rollCount : 0,
        isGameOver: isOver,
        bonusTaken: isBonus ? bonusTaken || state.rollCount > 0 : false,
        moveHistory: [
          ...state.moveHistory,
          {
            playerIndex: state.activePlayerIndex,
            category: action.category,
            previousScore,
            previousActivePlayerIndex: state.activePlayerIndex,
            previousDice: [...state.dice],
            previousHeldDice: [...state.heldDice],
            previousRollCount: state.rollCount,
            previousBonusTaken: bonusTaken,
          },
        ],
      };
    }

    case 'UNDO_MOVE': {
      if (state.moveHistory.length === 0) return state;

      const lastMove = state.moveHistory[state.moveHistory.length - 1];
      const newHistory = state.moveHistory.slice(0, -1);

      const newPlayers = [...state.players];
      const player = newPlayers[lastMove.playerIndex];
      newPlayers[lastMove.playerIndex] = {
        ...player,
        scores: {
          ...player.scores,
          [lastMove.category]: lastMove.previousScore,
        },
      };

      return {
        ...state,
        players: newPlayers,
        activePlayerIndex: lastMove.previousActivePlayerIndex,
        dice: lastMove.previousDice,
        heldDice: lastMove.previousHeldDice,
        rollCount: lastMove.previousRollCount,
        bonusTaken: !!lastMove.previousBonusTaken,
        isGameOver: false, // if we undo, the game cannot be over
        moveHistory: newHistory,
      };
    }

    case 'SET_PLAYERS': {
      return {
        ...state,
        players: action.names.map((name) => ({
          id: generateUUID(),
          name,
          scores: createEmptyScores(),
        })),
        activePlayerIndex: 0,
        dice: [1, 2, 3, 4, 5],
        heldDice: [false, false, false, false, false],
        rollCount: 0,
        bonusTaken: false,
        isGameOver: false,
        moveHistory: [],
      };
    }

    case 'RENAME_PLAYERS': {
      if (action.names.length !== state.players.length) return state;
      return {
        ...state,
        players: state.players.map((p, i) => ({ ...p, name: action.names[i] })),
      };
    }

    case 'SWITCH_PLAYER': {
      if (action.index === state.activePlayerIndex || !state.players[action.index]) return state;
      // A roll belongs to who rolled it: the other player starts a turn of their own.
      return {
        ...state,
        activePlayerIndex: action.index,
        dice: [1, 2, 3, 4, 5],
        heldDice: [false, false, false, false, false],
        rollCount: 0,
        bonusTaken: false,
      };
    }

    case 'NEW_GAME': {
      return {
        ...state,
        players: state.players.map((p) => ({
          ...p,
          scores: createEmptyScores(),
        })),
        activePlayerIndex: 0,
        dice: [1, 2, 3, 4, 5],
        heldDice: [false, false, false, false, false],
        rollCount: 0,
        bonusTaken: false,
        isGameOver: false,
        moveHistory: [],
      };
    }

    default:
      return state;
  }
}

/**
 * Whether the active player already took the bonus for the roll on the table. That roll must then
 * fill a box: no more rolling or holding. Saves from before `bonusTaken` existed: derived from the
 * last move.
 */
export function isBonusTaken(state: KniffelState): boolean {
  if (state.rollCount === 0) return false;
  const last = state.moveHistory[state.moveHistory.length - 1];
  return (
    state.bonusTaken ??
    (!!last &&
      last.category === 'kniffel_bonus' &&
      last.playerIndex === state.activePlayerIndex &&
      last.previousRollCount === state.rollCount)
  );
}
