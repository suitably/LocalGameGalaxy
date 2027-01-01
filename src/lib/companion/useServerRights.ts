import { useEffect, useState } from 'react';
import { companionRequest } from './companionHttp';
import { companionConnection } from './companionSettings';
import { onServerConnectionChanged } from './companionSettingsEvents';

/** What the current companion-server key may do (`describeCaller` in `server/src/core/auth.ts`). */
export interface ServerRights {
  /** Change server settings (directories, preferences, USDB credentials). */
  allowManagement: boolean;
  /** Remove songs and their files; moving a song into another one removes it too (#2196). */
  allowSongDeletion: boolean;
  /** Change a song's title, artist, lyrics, recording or video. */
  allowSongEditing: boolean;
}

export const ALL_SERVER_RIGHTS: ServerRights = {
  allowManagement: true,
  allowSongDeletion: true,
  allowSongEditing: true,
};

/**
 * Rights of the current key. Optimistic until known, and for a server too old to report one: the
 * server enforces every right with 403 anyway, this only hides dead controls.
 */
export function useServerRights(): ServerRights {
  const [rights, setRights] = useState(ALL_SERVER_RIGHTS);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (!companionConnection()) return;
      try {
        const me = await companionRequest<Partial<ServerRights> | null>('/api/auth/me');
        if (cancelled) return;
        setRights({
          allowManagement: me?.allowManagement !== false,
          allowSongDeletion: me?.allowSongDeletion !== false,
          allowSongEditing: me?.allowSongEditing !== false,
        });
      } catch {
        if (!cancelled) setRights(ALL_SERVER_RIGHTS);
      }
    };
    void refresh();
    const unsubscribe = onServerConnectionChanged(refresh);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return rights;
}
