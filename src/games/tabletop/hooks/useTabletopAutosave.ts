/**
 * Saves the running game shortly after each change [ID: HOOK-TABLETOP-AUTOSAVE]
 *
 * Only the device that owns the state saves (host or local play); phones resume via snapshot.
 * A table of another game than the one `key` belongs to is never saved under it (#1300).
 */
import { useEffect } from 'react';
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
  useEffect(() => {
    if (!enabled || !belongs) return;
    const timer = setTimeout(() => {
      saveTabletopSession(key, game).catch((err) =>
        console.warn('[Tabletop] Autosave failed:', err),
      );
    }, delayMs);
    return () => clearTimeout(timer);
  }, [key, game, enabled, belongs, delayMs]);
}
