/**
 * A signal for work a component waits for, aborted when it unmounts [ID: HOOK-UNMOUNT-SIGNAL]
 */
import { useCallback, useEffect, useRef } from 'react';

/** Gives a function that returns the signal; call it when the work starts, after the first render. */
export function useUnmountSignal(): () => AbortSignal | undefined {
  const mounted = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    mounted.current = controller;
    return () => controller.abort();
  }, []);
  return useCallback(() => mounted.current?.signal, []);
}
