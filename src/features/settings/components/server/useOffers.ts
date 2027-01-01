import { useEffect, useState } from 'react';

const POLL_MS = 1500;

/**
 * Offers of the connected server. Read while it still compares, and again after a copy job; null
 * when the server cannot say (an older one has no route). `read` must be a stable function.
 */
export function useOffers<T extends { checking: boolean }>(
  read: () => Promise<T>,
  copying: boolean,
): T | null {
  const [state, setState] = useState<T | null>(null);

  useEffect(() => {
    if (copying) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = () => {
      void read()
        .then((next) => {
          if (cancelled) return;
          setState(next);
          if (next.checking) timer = setTimeout(poll, POLL_MS);
        })
        .catch(() => undefined);
    };
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [read, copying]);

  return state;
}
