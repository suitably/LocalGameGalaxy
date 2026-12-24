/**
 * Pausable countdown in seconds [ID: HOOK-PAUSABLE-COUNTDOWN]
 *
 * `onDone` fires once, from an effect, when the running countdown reaches 0. A countdown that
 * starts at 0 means "no time limit" and never fires. For a deadline shared between devices use
 * `useCountdownTo`.
 *
 * To carry a countdown over a reload, save what `onClock` reports and pass it as `from`.
 */
import { useEffect, useRef, useState } from 'react';

export interface CountdownClock {
  left: number;
  paused: boolean;
}

interface CountdownOptions {
  /** Where to go on; default: the full time, running. */
  from?: CountdownClock;
  /** Called with every change of the clock. */
  onClock?: (clock: CountdownClock) => void;
}

export const countdownExpired = (start: number, left: number) => start > 0 && left <= 0;

/** A clock read from storage. */
export const isCountdownClock = (v: unknown): v is CountdownClock => {
  if (typeof v !== 'object' || v === null) return false;
  const { left, paused } = v as Partial<Record<keyof CountdownClock, unknown>>;
  return typeof left === 'number' && typeof paused === 'boolean';
};

export function usePausableCountdown(
  seconds: number,
  onDone: () => void,
  { from, onClock }: CountdownOptions = {},
) {
  const [left, setLeft] = useState(from?.left ?? seconds);
  const [paused, setPaused] = useState(from?.paused ?? false);
  const onDoneRef = useRef(onDone);
  const onClockRef = useRef(onClock);
  const expired = countdownExpired(seconds, left);

  useEffect(() => {
    onDoneRef.current = onDone;
    onClockRef.current = onClock;
  });

  useEffect(() => {
    onClockRef.current?.({ left, paused });
  }, [left, paused]);

  useEffect(() => {
    if (expired) onDoneRef.current();
  }, [expired]);

  useEffect(() => {
    if (paused || left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left, paused]);

  return { left, paused, togglePaused: () => setPaused((p) => !p) };
}
