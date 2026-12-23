/**
 * Where a table's game comes from, and which state a table starts with [ID: GAME-TABLETOP-SOURCE]
 *
 * Order: running session → device game (`custom_games`) → starter JSON → companion server.
 * A device-only or starter game may have a default template on this device (#547); a new table
 * of such a game starts from it. Server games use the server's template. The offline copy the game
 * manager keeps in `custom_games` is a server game too (#1348): it is loaded from the device, and a
 * local template stored for it by an older version applies until it is reset.
 */
import { validateAndSanitizeGame, type RawTabletopGameInput } from './gameValidator';
import type { TabletopGameDefinition } from './types';

/**
 * `device`: exists only in `custom_games`; `starter`: `public/games/tabletop/<id>.json`; `server`:
 * in the companion server's library, also when an offline copy is loaded from this device.
 */
export type TableOrigin = 'device' | 'starter' | 'server';

export interface GameSourceLoaders {
  /** The saved session of this table, already checked to belong to this game. */
  session: () => Promise<TabletopGameDefinition | null>;
  localTemplate: () => Promise<TabletopGameDefinition | null>;
  deviceGame: () => Promise<TabletopGameDefinition | null>;
  /** Whether `deviceGame` is the offline copy of a server game. */
  isServerCopy: () => Promise<boolean>;
  starterGame: () => Promise<RawTabletopGameInput | null>;
  /** null when no companion server is configured. */
  serverGame: (() => Promise<TabletopGameDefinition>) | null;
}

export interface ResolvedTable {
  game: TabletopGameDefinition;
  /** null for a resumed session whose game no longer exists here (e.g. server not configured). */
  origin: TableOrigin | null;
  startedFrom: 'session' | 'template' | 'original';
  /** The game was just loaded from the companion server, not from something stored here. */
  freshFromServer: boolean;
}

interface OriginalGame {
  origin: TableOrigin;
  game: TabletopGameDefinition | null;
  /** Found in `custom_games`. */
  onDevice: boolean;
}

/** Whether the table may be stored as (or reset from) a default template on this device. */
export const supportsLocalTemplate = (origin: TableOrigin | null): boolean =>
  origin === 'device' || origin === 'starter';

/** Finds the original game; `loadServer` is false when only its origin is needed. */
async function findOriginal(
  loaders: GameSourceLoaders,
  loadServer: boolean,
): Promise<OriginalGame | null> {
  const device = await loaders.deviceGame();
  if (device) {
    // without a configured server the copy is all there is: it is used like a device game
    const isCopy = loaders.serverGame !== null && (await loaders.isServerCopy());
    return {
      origin: isCopy ? 'server' : 'device',
      game: validateAndSanitizeGame(device),
      onDevice: true,
    };
  }
  const starter = await loaders.starterGame();
  if (starter) {
    return { origin: 'starter', game: validateAndSanitizeGame(starter), onDevice: false };
  }
  if (!loaders.serverGame) return null;
  return {
    origin: 'server',
    game: loadServer ? await loaders.serverGame() : null,
    onDevice: false,
  };
}

/** Resolves the game of a table; null when no source knows the game id. */
export async function resolveTableGame(
  gameId: string,
  loaders: GameSourceLoaders,
): Promise<ResolvedTable | null> {
  const session = await loaders.session();
  if (session) {
    const original = await findOriginal(loaders, false);
    return {
      game: session,
      origin: original?.origin ?? null,
      startedFrom: 'session',
      freshFromServer: false,
    };
  }

  const original = await findOriginal(loaders, true);
  if (!original?.game) return null;

  if (supportsLocalTemplate(original.origin) || original.onDevice) {
    const template = await loaders.localTemplate();
    if (template) {
      return {
        game: validateAndSanitizeGame({ ...template, id: gameId }),
        origin: original.origin,
        startedFrom: 'template',
        freshFromServer: false,
      };
    }
  }
  return {
    game: original.game,
    origin: original.origin,
    startedFrom: 'original',
    freshFromServer: original.origin === 'server' && !original.onDevice,
  };
}
