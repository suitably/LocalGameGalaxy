import { useEffect, type RefObject } from 'react';

/** A search younger than this is left alone when the page returns to the foreground. */
const RESUME_RETRY_MIN_MS = 5000;

/**
 * Back in the foreground or back online while not connected: search again right away. Timers
 * were paused meanwhile and the tracker sockets may be dead, with a long backoff before they retry.
 */
export function useRetryOnResume(
  autoConnect: boolean,
  isConnectedRef: RefObject<boolean>,
  lastConnectAtRef: RefObject<number>,
  connectRef: RefObject<(() => Promise<void>) | undefined>,
): void {
  useEffect(() => {
    if (!autoConnect) return;
    const retryNow = () => {
      if (document.visibilityState !== 'visible' || isConnectedRef.current) return;
      if (Date.now() - lastConnectAtRef.current < RESUME_RETRY_MIN_MS) return;
      void connectRef.current?.();
    };
    document.addEventListener('visibilitychange', retryNow);
    window.addEventListener('online', retryNow);
    return () => {
      document.removeEventListener('visibilitychange', retryNow);
      window.removeEventListener('online', retryNow);
    };
  }, [autoConnect, isConnectedRef, lastConnectAtRef, connectRef]);
}
