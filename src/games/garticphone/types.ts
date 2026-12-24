/** `drawing` stands for every round after the first; a player's own task is `getGarticRoundTask`. */
type GarticPhase = 'lobby' | 'prompt' | 'drawing' | 'guessing' | 'reveal' | 'finished';

export type GarticTask = 'prompt' | 'drawing' | 'guessing';

export interface GarticPlayer {
  id: string;
  name: string;
  avatar?: string;
  isHost?: boolean;
  ready?: boolean;
}

export interface GarticStep {
  type: 'prompt' | 'drawing';
  authorId: string;
  authorName: string;
  /** Text for prompt/guess. A drawing: in the room state its blob reference, on screen its JSON. */
  content: string;
  timestamp: number;
  roundIndex?: number;
}

export interface GarticBook {
  ownerId: string;
  ownerName: string;
  steps: GarticStep[];
}

export interface GarticGameState {
  id: string;
  roomId: string;
  hostId: string;
  phase: GarticPhase;
  roundIndex: number;
  totalRounds: number;
  players: GarticPlayer[];
  books: GarticBook[];
  assignments?: Record<string, string>;
  currentRevealBookIndex: number;
  currentRevealStepIndex: number;
}
