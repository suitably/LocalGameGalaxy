import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { remoteLibraryApi } from '../../../lib/companion/remoteLibraryApi';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { isDownloading, needsReload, newlyAway } from '../logic/remoteLibrary';
import { getRemoteStatus, setRemoteStatus } from './remoteLibraryStore';

/** How often the server is asked about the other devices; more often while copying a song. */
export const REMOTE_POLL_MS = 15_000;
const DOWNLOAD_POLL_MS = 2_000;

/**
 * Follows the owner's other devices while the library is shown: reads the song list again when it
 * changed (`reload`), and says once when a device's songs are gone. `enabled`: this device's songs
 * come from its own server. Stops at a server that knows no such thing.
 */
export function useRemoteLibrary(enabled: boolean, reload: () => void): void {
  const { t } = useTranslation();
  const notify = useNotify();
  const latest = useRef({ t, notify, reload });
  useEffect(() => {
    latest.current = { t, notify, reload };
  });

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      try {
        const next = await remoteLibraryApi.status();
        if (stopped || !Array.isArray(next?.devices)) return;
        const before = getRemoteStatus();
        setRemoteStatus(next);
        for (const { name } of newlyAway(before?.devices ?? [], next.devices)) {
          latest.current.notify(latest.current.t('melodiq.remote_library.away', { name }));
        }
        if (needsReload(before, next)) latest.current.reload();
      } catch (e: unknown) {
        // an older server, or a key that may not: there is nothing to follow
        if (e instanceof CompanionRequestError && [401, 403, 404].includes(e.status)) return;
      }
      if (stopped) return;
      const busy = isDownloading(getRemoteStatus()?.download ?? null);
      timer = setTimeout(() => void ask(), busy ? DOWNLOAD_POLL_MS : REMOTE_POLL_MS);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
      setRemoteStatus(null);
    };
  }, [enabled]);
}
