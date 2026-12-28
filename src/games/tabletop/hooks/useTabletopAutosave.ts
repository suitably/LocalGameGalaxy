/**
 * Saves the running game shortly after each change [ID: HOOK-TABLETOP-AUTOSAVE]
 *
 * Only the device that owns the state saves (host or local play); phones resume via snapshot.
 * A table of another game than the one `key` belongs to is never saved under it (#1300).
 * A change still waiting is written at once when the table is left or the page is hidden (#1772).
 * A table that cannot be stored brings up the app's storage warning (#2264).
 */
import { useCallback, useEffect, useRef } from 'react';
import { reportStorageWriteFailure } from '../../../lib/storageWriteFailure';
import { saveTabletopSession } from '../logic/tabletopStorage';
import type { TabletopGameDefinition } from '../logic/types';

const AUTOSAVE_DELAY_MS = 1000;

export function useTabletopAutosave(
  key: string,
  gameId: string,
  game: TabletopGameDefinition,
  enabled: boolean,
  delayMs = AUTOSAVE_DELAY_MS,
) {
  const belongs = game.id === gameId;
  /** The newest table that is not written yet. */
  const unsaved = useRef<{ key: string; game: TabletopGameDefinition } | null>(null);

  const flush = useCallback(() => {
    const pending = unsaved.current;
    unsaved.current = null;
    if (!pending) return;
    saveTabletopSession(pending.key, pending.game).catch((err) => {
      console.warn('[Tabletop] Autosave failed:', err);
      reportStorageWriteFailure('tabletop session', err);
    });
  }, []);

  useEffect(() => {
    // another table was opened without leaving the page
    if (unsaved.current && unsaved.current.key !== key) flush();
    // a table that loads again ("Restart game") drops what it replaces
    unsaved.current = enabled && belongs ? { key, game } : null;
    if (!unsaved.current) return;
    const timer = setTimeout(flush, delayMs);
    return () => clearTimeout(timer);
  }, [key, game, enabled, belongs, delayMs, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);
}
