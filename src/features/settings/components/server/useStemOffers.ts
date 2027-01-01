import { useEffect, useState } from 'react';
import { libraryShareApi, type StemOffers } from '../../../../lib/companion/libraryShareApi';

const POLL_MS = 1500;

/**
 * The songs here whose separated tracks the connected server has. Read while it still compares,
 * and again after a copy job; null when the server cannot say (an older one has no route).
 */
export function useStemOffers(copying: boolean): StemOffers | null {
  const [state, setState] = useState<StemOffers | null>(null);

  useEffect(() => {
    if (copying) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      void libraryShareApi
        .stemOffers()
        .then((next) => {
          if (cancelled) return;
          setState(next);
          if (next.checking) timer = setTimeout(read, POLL_MS);
        })
        .catch(() => undefined);
    };
    read();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [copying]);

  return state;
}
