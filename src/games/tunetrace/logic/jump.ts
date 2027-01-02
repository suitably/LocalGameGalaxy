/**
 * Jumping back and forward within a song [ID: GAME-TUNETRACE-JUMP-LOGIC]
 */

export const JUMP_SECONDS = 10;
/** A jump forward leaves at least so much to hear, instead of ending the song. */
const LAST_SECONDS = 2;

/**
 * Where a jump of `step` seconds from `now` ends: not before the start and not past the end, which
 * is that of the song or, when only its start may play, of the clip. 0 stands for "not known" and
 * "no clip".
 */
export function jumpTarget(now: number, step: number, duration: number, clipSeconds: number) {
  const end = Math.min(duration || Infinity, clipSeconds || Infinity);
  const last = Math.max(0, now, end - LAST_SECONDS);
  return Math.min(Math.max(0, now + step), last);
}
