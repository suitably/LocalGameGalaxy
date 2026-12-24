export type KniffelCategory =
  | 'ones'
  | 'twos'
  | 'threes'
  | 'fours'
  | 'fives'
  | 'sixes'
  | 'three_of_a_kind'
  | 'four_of_a_kind'
  | 'full_house'
  | 'small_straight'
  | 'large_straight'
  | 'kniffel'
  | 'chance'
  | 'kniffel_bonus';

/**
 * `kniffel`: house rules of this app (each further Kniffel 50). `international`: each further
 * five of a kind 100 (only after a scored 50), and it counts as a joker for Full House and the
 * straights once the Kniffel box is filled. The forced upper-box order is not enforced.
 */
export type KniffelRules = 'kniffel' | 'international';

export interface KniffelScores {
  ones: number | null;
  twos: number | null;
  threes: number | null;
  fours: number | null;
  fives: number | null;
  sixes: number | null;
  three_of_a_kind: number | null;
  four_of_a_kind: number | null;
  full_house: number | null;
  small_straight: number | null;
  large_straight: number | null;
  kniffel: number | null;
  chance: number | null;
  kniffel_bonus: number | null; // Tracks number of bonuses (e.g. 0, 1, 2...)
}

export interface KniffelPlayer {
  id: string;
  name: string;
  scores: KniffelScores;
}

interface KniffelMoveHistoryEntry {
  playerIndex: number;
  category: KniffelCategory;
  previousScore: number | null;
  previousActivePlayerIndex: number;
  previousDice: number[];
  previousHeldDice: boolean[];
  previousRollCount: number;
  previousBonusTaken?: boolean;
}

export interface KniffelState {
  players: KniffelPlayer[];
  activePlayerIndex: number;
  dice: number[];
  heldDice: boolean[];
  rollCount: number;
  isGameOver: boolean;
  moveHistory: KniffelMoveHistoryEntry[];
  /** The extra-Kniffel bonus was taken this turn (reset when a category is scored). */
  bonusTaken?: boolean;
}

export type KniffelAction =
  | { type: 'ROLL_DICE'; dice: number[] }
  | { type: 'TOGGLE_HOLD_DIE'; index: number }
  | { type: 'SCORE_CATEGORY'; category: KniffelCategory; score: number }
  | { type: 'UNDO_MOVE' }
  | { type: 'NEW_GAME' }
  | { type: 'SET_PLAYERS'; names: string[] }
  /** New names for the same players, by seat; the game goes on. */
  | { type: 'RENAME_PLAYERS'; names: string[] }
  | { type: 'SWITCH_PLAYER'; index: number };
