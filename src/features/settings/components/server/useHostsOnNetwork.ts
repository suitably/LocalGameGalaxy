import { useCallback, useEffect, useState } from 'react';
import { libraryShareApi, type HostsOnNetwork } from '../../../../lib/companion/libraryShareApi';

const POLL_MS = 5000;

/**
 * The hosts on the server's network, read again every few seconds while shown. Null until the
 * server answered, and for good on an older one without the route.
 */
export function useHostsOnNetwork() {
  const [network, setNetwork] = useState<HostsOnNetwork | null>(null);

  useEffect(() => {
    let cancelled = false;
    const read = () =>
      void libraryShareApi.discovery().then(
        (next) => !cancelled && setNetwork(next),
        () => undefined,
      );
    read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const announce = useCallback((on: boolean) => {
    void libraryShareApi.announce(on).then(setNetwork, () => undefined);
  }, []);

  return { network, announce };
}
