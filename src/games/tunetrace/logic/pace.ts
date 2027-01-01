/**
 * How much of a song plays and how long a turn takes in the game with timelines
 * [ID: GAME-TUNETRACE-PACE-LOGIC]
 */

/** Seconds from the start of a song that play before the solution; 0 for the whole song. */
export const CLIPS = [0, 30, 15] as const;
/** Seconds for one turn, from the moment the song plays; 0 for no limit. */
export const TURN_LIMITS = [0, 90, 60, 30] as const;

export interface Pace {
  clipSeconds: number;
  turnSeconds: number;
}

export const UNHURRIED: Pace = { clipSeconds: 0, turnSeconds: 0 };
