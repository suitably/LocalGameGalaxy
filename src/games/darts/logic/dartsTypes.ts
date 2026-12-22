export type ThrowMultiplier = 1 | 2 | 3;
export type ThrowValue =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 25
  | 50
  | 0;

export interface DartThrow {
  value: ThrowValue;
  multiplier: ThrowMultiplier;
  score: number; // calculated: value * multiplier
}

export interface Turn {
  playerId: string;
  throws: DartThrow[];
  scoreBefore: number;
  scoreAfter: number;
  busted: boolean;
}

export interface Player {
  id: string;
  name: string;
}

export type GameMode = '301' | '501' | 'count_up';

export interface GameSettings {
  mode: GameMode;
  doubleOut: boolean;
}

export type DartsResult =
  | { status: 'running' }
  | { status: 'won'; winnerId: string }
  | { status: 'draw'; playerIds: string[] };

export interface PersistedState {
  settings: GameSettings;
  players: Player[];
  turns: Turn[];
  currentPlayerIndex: number;
  currentTurnThrows: DartThrow[];
  winner: string | null;
}
