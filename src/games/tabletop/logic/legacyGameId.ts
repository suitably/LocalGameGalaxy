/**
 * The id an imported server game had before #1329 [ID: GAME-TABLETOP-LEGACY-ID]
 *
 * PCIO, VirtualTabletop and TTS files of the companion server used to get an id made from the
 * game's name instead of the server's id. Saves and offline copies made then still carry it, so
 * such a game keeps it as `legacyId`. Several games may share one old id (same name): saves are
 * therefore looked up under both ids, never moved.
 */
import {
  dropTabletopGameRecord,
  getLocalTemplate,
  getTabletopGame,
  hasTabletopSession,
} from './tabletopStorage';
import type { TabletopGameDefinition } from './types';

declare module './types' {
  interface TabletopGameDefinition {
    /** Name-based id under which older versions stored saves and copies of this server game. */
    legacyId?: string;
  }
}

/** Lists the saves of a game under its id and its old one, newest first. */
export async function listUnderBothIds<T extends { savedAt: number }>(
  list: (gameId: string) => Promise<T[]>,
  gameId: string,
  legacyId: string | undefined,
): Promise<T[]> {
  if (!legacyId) return list(gameId);
  const [current, old] = await Promise.all([list(gameId), list(legacyId)]);
  return [...current, ...old].sort((a, b) => b.savedAt - a.savedAt);
}

/** The game's content; ids, dates and the server's changing address and token do not count. */
const contentOf = (game: TabletopGameDefinition): string =>
  JSON.stringify({
    ...game,
    id: undefined,
    legacyId: undefined,
    updatedAt: undefined,
    assetFiles: undefined,
  }).replace(/https?:\/\/[^/"]+(\/tabletop\/media\?path=[^&"]*)&token=[^&"]*/g, '$1');

/**
 * Removes the offline copy older versions kept under the old id, once `game` is stored under the
 * server's id; else the game is listed twice. A copy that differs, has a running table or a
 * default template may be the player's own and stays.
 */
export async function replaceLegacyCopy(game: TabletopGameDefinition): Promise<void> {
  const { legacyId } = game;
  if (!legacyId || legacyId === game.id) return;
  const old = await getTabletopGame(legacyId);
  if (!old || contentOf(old) !== contentOf(game)) return;
  if ((await getLocalTemplate(legacyId)) || (await hasTabletopSession(legacyId))) return;
  await dropTabletopGameRecord(legacyId);
}
