/**
 * Pausable countdown in seconds [ID: HOOK-PAUSABLE-COUNTDOWN]
 *
 * `onDone` fires once, from an effect, when the running countdown reaches 0. A countdown that
 * starts at 0 means "no time limit" and never fires. For a deadline shared between devices use
 * `useCountdownTo`.
 */
import { useEffect, useRef, useState } from 'react';

export const countdownExpired = (start: number, left: number) => start > 0 && left <= 0;

export function usePausableCountdown(seconds: number, onDone: () => void) {
  const [left, setLeft] = useState(seconds);
  const [paused, setPaused] = useState(false);
  const onDoneRef = useRef(onDone);
  const expired = countdownExpired(seconds, left);

  useEffect(() => {
    onDoneRef.current = onDone;
  });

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
