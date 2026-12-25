import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  applyServerSetup,
  planServerSetup,
  takeServerSetup,
  type ServerSetup,
} from '../lib/companion/setupLink';

/**
 * Takes a companion server setup out of the address bar, on start and after every navigation (a
 * scanned code opens its link in the app) [ID: HOOK-SERVER-SETUP-LINK]
 *
 * The one place for all setup links (#1389, #1742): the values leave the address at once, a known
 * or local server is stored, any other waits in `pending` until the user answers.
 */
export function useServerSetupLink() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [pending, setPending] = useState<ServerSetup | null>(null);

  const taken = useMemo(() => {
    const found = takeServerSetup({ search, hash });
    return found && { ...found, plan: found.setup && planServerSetup(found.setup) };
  }, [search, hash]);

  const [handled, setHandled] = useState<typeof taken>(null);
  if (taken !== handled) {
    setHandled(taken);
    if (taken?.plan === 'confirm') setPending(taken.setup);
  }

  useEffect(() => {
    if (!taken) return;
    if (taken.setup && taken.plan === 'apply') applyServerSetup(taken.setup);
    if (!taken.setup) console.warn('[ServerSetup] Ignored a server address that is not http(s).');
    navigate({ pathname, ...taken.rest }, { replace: true });
  }, [taken, pathname, navigate]);

  const accept = useCallback(() => {
    if (pending) applyServerSetup(pending);
    setPending(null);
  }, [pending]);
  const decline = useCallback(() => setPending(null), []);

  return { pending, accept, decline };
}
