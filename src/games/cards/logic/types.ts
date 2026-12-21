type CardTrackerType = 'lives_elimination' | 'bids_and_tricks' | 'score_accumulator';

export interface CardGameDefinition {
  id: string;
  name: string;
  nameKey?: string;
  description: string;
  descriptionKey?: string;
  trackerType: CardTrackerType;
  defaultLives?: number;
  minPlayers?: number;
  maxPlayers?: number;
  color?: string;
  isCustom?: boolean;
  author?: string;
  scoringRules?: {
    correctBidBonus?: number;
    pointsPerTrick?: number;
    diffPenalty?: number;
    feuerPoints?: number;
    allowEqualBidsAndCards?: boolean;
    roundsSequence?: number[];
  };
}

export interface CardPlayer {
  id: string;
  name: string;
  lives: number;
  isSwimming: boolean;
  isEliminated: boolean;
  score: number;
  roundScores: number[];
  bids: number[];
  tricksWon: number[];
}
