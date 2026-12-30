import { Hono, type Context } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import { serverConfig } from '../../../config';
import { audit } from '../../../core/audit';
import { hasPermission } from '../../../core/auth';
import { writeFileAtomic } from '../../../utils/atomicWrite';
import { cleanUploadName } from '../../../utils/scoreFiles';
import {
  getGameCache,
  isSavedGame,
  keepPrivate,
  parseGameFile,
  removeGameFromCache,
  savedGamesRoot,
  upsertGameInCache,
} from '../services/scanner';
import { toClientGameEntry as toClient } from './games';
import { withoutMediaKeys } from '../services/mediaAddresses';
import type { HonoEnv, TabletopGameEntry } from '../../../core/types';

/** Save, overwrite and delete games from the client (see `savedGamesRoot`). */
export const tabletopLibraryRouter = new Hono<HonoEnv>();

const MAX_GAME_BYTES = 50 * 1024 * 1024;
/** A request may carry the game as text in JSON (`rawJson`), where every quote takes two bytes. */
export const MAX_GAME_BODY_BYTES = 2 * MAX_GAME_BYTES;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Reads `{ game }` (object) or `{ rawJson }` (string); returns the JSON text or an error message.
 * The text holds no media key, whatever the app sent (#2291).
 */
export function parseGameBody(body: unknown): { json: string; name: string } | string {
  if (!body || typeof body !== 'object') return 'Body must be a JSON object';
  const b = body as Record<string, unknown>;
  let game: unknown = b.game;
  if (typeof b.rawJson === 'string') {
    try {
      game = JSON.parse(b.rawJson);
    } catch {
      return 'rawJson is not valid JSON';
    }
  }
  if (!game || typeof game !== 'object' || Array.isArray(game)) return 'game must be a JSON object';
  const json = withoutMediaKeys(JSON.stringify(game, null, 2));
  if (Buffer.byteLength(json) > MAX_GAME_BYTES) return 'Game is too large';
  const g = game as Record<string, unknown>;
  const rawName = [b.name, g.name, g.SaveName].find((v) => typeof v === 'string' && v.trim());
  return { json, name: (rawName as string | undefined)?.trim() || 'Game' };
}

/** Writes the JSON and indexes it; a file the scanner does not recognise as a game is removed again. */
export async function writeGame(jsonPath: string, json: string): Promise<TabletopGameEntry | null> {
  await fs.promises.mkdir(path.dirname(jsonPath), { recursive: true });
  await writeFileAtomic(jsonPath, json);
  const entry = await parseGameFile(jsonPath);
  if (entry) upsertGameInCache(entry);
  return entry;
}

/**
 * Creates a folder of its own for a new game: `<base>`, or `<base> (2)`, `<base> (3)` … when the
 * name is taken. `mkdir` itself decides whether it is free, so two games saved with the same name
 * at the same moment never share a folder.
 */
async function claimGameFolder(base: string): Promise<string> {
  await fs.promises.mkdir(savedGamesRoot(), { recursive: true });
  for (let i = 1; ; i++) {
    const folder = path.join(savedGamesRoot(), i === 1 ? base : `${base} (${i})`);
    try {
      await fs.promises.mkdir(folder);
      return folder;
    } catch (e: unknown) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
}

export function ensureScanned(): void {
  // a save folder that is not configured yet becomes the first tabletop directory
  if (serverConfig.tabletopDirectories.length === 0) {
    fs.mkdirSync(serverConfig.tabletopSaveRoot, { recursive: true });
    serverConfig.addTabletopDirectory(path.resolve(serverConfig.tabletopSaveRoot));
  }
}

function savedEntry(c: Context<HonoEnv>): TabletopGameEntry | Response {
  const entry = getGameCache().find((g) => g.id === c.req.param('id'));
  if (!entry) return c.json({ error: 'Game not found' }, 404);
  if (!isSavedGame(entry))
    return c.json({ error: 'Only games saved via the API can be changed' }, 403);
  return entry;
}

// POST /api/tabletop/games — save a new game ({ game } or { rawJson }, optional { name })
tabletopLibraryRouter.post('/api/tabletop/games', async (c) => {
  const parsed = parseGameBody(await c.req.json().catch(() => null));
  if (typeof parsed === 'string') return c.json({ error: parsed }, 400);
  try {
    ensureScanned();
    const base = cleanUploadName(parsed.name.replace(/[/\\]/g, '_')).replace(/\.+$/, '') || 'Game';
    const folder = await claimGameFolder(base);
    const entry = await writeGame(path.join(folder, 'game.json'), parsed.json);
    if (!entry) {
      await fs.promises.rm(folder, { recursive: true, force: true });
      return c.json({ error: 'Not a recognised tabletop game definition' }, 400);
    }
    return c.json(toClient(entry), 201);
  } catch (e: unknown) {
    return c.json({ error: `Failed to save game: ${errorText(e)}` }, 500);
  }
});

// PUT /api/tabletop/games/:id — overwrite a saved game
tabletopLibraryRouter.put('/api/tabletop/games/:id', async (c) => {
  const entry = savedEntry(c);
  if (entry instanceof Response) return entry;
  const parsed = parseGameBody(await c.req.json().catch(() => null));
  if (typeof parsed === 'string') return c.json({ error: parsed }, 400);
  const previous = await fs.promises.readFile(entry.jsonPath, 'utf-8').catch(() => null);
  try {
    const json = entry.private ? keepPrivate(parsed.json) : parsed.json;
    const updated = await writeGame(entry.jsonPath, json);
    if (!updated) {
      if (previous !== null) await writeGame(entry.jsonPath, previous);
      return c.json({ error: 'Not a recognised tabletop game definition' }, 400);
    }
    return c.json(toClient(updated));
  } catch (e: unknown) {
    return c.json({ error: `Failed to save game: ${errorText(e)}` }, 500);
  }
});

// DELETE /api/tabletop/games/:id — remove a saved game with its folder
tabletopLibraryRouter.delete('/api/tabletop/games/:id', async (c) => {
  if (!hasPermission(c, 'allowTabletopGameDeletion')) {
    return c.json({ error: 'Permission denied: deletion not allowed' }, 403);
  }
  const entry = savedEntry(c);
  if (entry instanceof Response) return entry;
  try {
    // a game saved via the API owns its folder; a file dropped straight into saved/ does not
    const folder = path.dirname(entry.jsonPath);
    const ownsFolder = path.resolve(folder) !== path.resolve(savedGamesRoot());
    await fs.promises.rm(ownsFolder ? folder : entry.jsonPath, { recursive: true, force: true });
    removeGameFromCache(entry);
    audit('tabletop.game_deleted', c, { id: entry.id, name: entry.name });
    return c.json({ success: true });
  } catch (e: unknown) {
    return c.json({ error: `Failed to delete game: ${errorText(e)}` }, 500);
  }
});
