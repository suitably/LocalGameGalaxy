/**
 * The server's sheet-music library as the song picker sees it [ID: GAME-MELODIQ-NOTES-SCORE-CATALOG]
 */
import { useCallback, useEffect, useState } from 'react';
import { createLogger } from '../../../lib/logger';
import { hasPairedServer } from '../../../modules/party';
import { loadScoreCatalog, type CatalogEntry } from './logic/scoreCatalog';

const log = createLogger('melodiq-notes');

/** After this long without an answer the picker shows the songs of this device instead. */
const SLOW_MS = 4000;

export type ScoreCatalogState =
  /** `off`: no server is paired, so nothing is asked. `failed`: it did not answer. */
  { status: 'off' | 'loading' | 'failed' } | { status: 'ready'; entries: CatalogEntry[] };

/** Loads the library when mounted (each time the picker opens); why it failed goes to the log. */
export function useScoreCatalog() {
  const [state, setState] = useState<ScoreCatalogState>(() => ({
    status: hasPairedServer() ? 'loading' : 'off',
  }));
  const [slow, setSlow] = useState(false);

  /** Reads the library again; the songs already listed stay until the answer is there. */
  const reload = useCallback(
    () =>
      loadScoreCatalog()
        .then((entries) => setState({ status: 'ready', entries }))
        .catch((e: unknown) => {
          log.warn('The song library could not be read:', e);
          setState((s) => (s.status === 'ready' ? s : { status: 'failed' }));
        }),
    [],
  );
  useEffect(() => {
    if (!hasPairedServer()) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    // an answer in time ends the wait, else the tab would change under the player's finger
    void reload().finally(() => clearTimeout(timer));
    return () => clearTimeout(timer);
  }, [reload]);

  /** Asks the server again, also one that was set up meanwhile. */
  const retry = useCallback(() => {
    if (!hasPairedServer()) return setState({ status: 'off' });
    setState({ status: 'loading' });
    void reload();
  }, [reload]);

  const reachable = state.status === 'ready' || state.status === 'loading';
  return { state, reload, retry, /** Worth opening the picker on. */ usable: reachable && !slow };
}

export type ScoreCatalog = ReturnType<typeof useScoreCatalog>;
