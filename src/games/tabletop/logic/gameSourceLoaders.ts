/**
 * The real sources behind `resolveTableGame`: IndexedDB, starter JSON, companion server
 * [ID: GAME-TABLETOP-SOURCE-LOADERS]
 */
import { companionConnection } from '../../../lib/companion/companionSettings';
import type { GameSourceLoaders } from './gameSource';
import type { RawTabletopGameInput } from './gameValidator';
import { loadServerGame } from './tabletopServerApi';
import {
  getLocalTemplate,
  getTabletopGame,
  getTabletopSession,
  isServerCopy,
  pruneRoomSessions,
} from './tabletopStorage';

async function fetchStarterGame(gameId: string): Promise<RawTabletopGameInput | null> {
  const res = await fetch(`/games/tabletop/${encodeURIComponent(gameId)}.json`);
  if (!res.ok) return null;
  try {
    return (await res.json()) as RawTabletopGameInput;
  } catch {
    // e.g. an HTML fallback page instead of a starter file
    return null;
  }
}

/**
 * `saveKey` is null when this device does not own the table state (phones in a room);
 * `fallbackName` names a server game whose file has no name.
 */
export function createGameSourceLoaders(
  gameId: string,
  saveKey: string | null,
  fallbackName?: string,
): GameSourceLoaders {
  return {
    session: async () => {
      if (!saveKey) return null;
      // the table opens either way
      await pruneRoomSessions(saveKey).catch((err) =>
        console.warn('[Tabletop] Removing old room tables failed:', err),
      );
      const session = await getTabletopSession(saveKey);
      return session && session.game.id === gameId ? session.game : null;
    },
    localTemplate: async () => (await getLocalTemplate(gameId))?.game ?? null,
    deviceGame: () => getTabletopGame(gameId),
    isServerCopy: () => isServerCopy(gameId),
    starterGame: () => fetchStarterGame(gameId),
    serverGame: companionConnection() ? () => loadServerGame(gameId, fallbackName) : null,
  };
}
