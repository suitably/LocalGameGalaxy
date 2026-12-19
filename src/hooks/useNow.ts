/**
 * Current time that re-renders on a fixed interval [ID: HOOK-USE-NOW]
 */
import { useEffect, useState } from 'react';

/**
 * `Date.now()` refreshed every `intervalMs` while `enabled`. The interval is cleared on unmount
 * and while disabled; the value stays at its last reading until the next tick after re-enabling.
 */
export function useNow(intervalMs: number, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);
  return now;
}
