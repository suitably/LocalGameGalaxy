/**
 * Time left until an absolute deadline [ID: HOOK-USE-COUNTDOWN-TO]
 */
import { useNow } from './useNow';

export interface CountdownState {
  /** Milliseconds until the deadline, never negative; 0 without a deadline. */
  msLeft: number;
  /** Whole seconds left, rounded up (0 only once the time is up). */
  secondsLeft: number;
  /** The deadline has passed; false without a deadline. */
  done: boolean;
}

export function countdownState(endsAt: number | null | undefined, now: number): CountdownState {
  if (endsAt === null || endsAt === undefined) return { msLeft: 0, secondsLeft: 0, done: false };
  const msLeft = Math.max(0, endsAt - now);
  return { msLeft, secondsLeft: Math.ceil(msLeft / 1000), done: msLeft === 0 };
}

/** Counts down to `endsAt` (epoch ms), re-rendering every `intervalMs`. */
export function useCountdownTo(
  endsAt: number | null | undefined,
  intervalMs = 250,
): CountdownState {
  const now = useNow(intervalMs);
  return countdownState(endsAt, now);
}
