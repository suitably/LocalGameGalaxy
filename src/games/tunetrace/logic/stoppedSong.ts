/**
 * What to do when YouTube stops a song in the middle [ID: GAME-TUNETRACE-STOPPED-SONG]
 *
 * In some browsers YouTube sends nothing after the first minute of a video: the player waits for
 * data and then reports an error. A new player at the same place often goes on, but not everywhere.
 */

/** A player that only waits for data this long has been stopped; YouTube's own error comes later. */
export const STALL_MS = 10_000;
/** A reopened song that got less far than this is stopped at the same place again. */
const MIN_GAIN_SECONDS = 20;

export interface Opening {
  /** Seconds into the song. */
  start: number;
  /** Opened again to go on from `start`; otherwise the song is at its start. */
  isResumed: boolean;
}

/** From the start, until the player presses play: the first minute always works. */
export const FROM_START: Opening = { start: 0, isResumed: false };

/**
 * How to open a song again that was opened with `last` and stopped at `position`. `jumped` are the
 * seconds skipped on the way by jumps, less than 0 when they went back: only what played counts.
 */
export function openAgain(last: Opening, position: number, jumped = 0): Opening {
  const isStuck = last.isResumed && position - last.start - jumped < MIN_GAIN_SECONDS;
  return isStuck ? FROM_START : { start: Math.floor(position), isResumed: true };
}
