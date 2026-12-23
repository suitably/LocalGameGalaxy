/**
 * One user action at a time that waits for an answer [ID: HOOK-TABLETOP-LATEST-TASK]
 *
 * Starting a new one, `cancel()` and unmounting abort the signal of the one before; the action
 * checks it after every wait, so an answer nobody waits for any more changes nothing (#1300).
 */
import { useCallback, useEffect, useRef } from 'react';

export function useLatestTask() {
  const running = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    running.current?.abort();
    running.current = null;
  }, []);

  const start = useCallback((): AbortSignal => {
    cancel();
    running.current = new AbortController();
    return running.current.signal;
  }, [cancel]);

  useEffect(() => cancel, [cancel]);

  return { start, cancel };
}
