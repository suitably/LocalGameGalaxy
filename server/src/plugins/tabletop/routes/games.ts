import { Hono, type Context } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import fg from 'fast-glob';
import { serverConfig } from '../../../config';
import { getRequestToken, hasPermission } from '../../../core/auth';
import { cloudflareTunnel } from '../../../core/tunnel';
import { getLocalIp } from '../../../utils/lanInterface';
import { getGameCache, isSavedGame, isScanning, rescanGames } from '../services/scanner';
import { clientMediaUrl, withClientMedia, type MediaClient } from '../services/mediaAddresses';
import { readTemplate } from '../services/saveStore';
import type {
  HonoEnv,
  TabletopGameEntry,
  ClientTabletopGameEntry,
  TabletopRawResponse,
} from '../../../core/types';

export const tabletopGamesRouter = new Hono<HonoEnv>();

export const toClientGameEntry = (entry: TabletopGameEntry): ClientTabletopGameEntry => {
  // Destructured only to omit server paths from the client payload.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { jsonPath: _jsonPath, assetsDir: _assetsDir, ...clientSafe } = entry;
  return { ...clientSafe, saved: isSavedGame(entry) };
};

/** The caller's own token, never the master token: the addresses made with it go back to the client. */
export const mediaClient = (c: Context<HonoEnv>): MediaClient => ({
  baseUrl: cloudflareTunnel.getUrl() ?? `http://${getLocalIp()}:${serverConfig.port}`,
  token: getRequestToken(c) ?? '',
});

// GET /api/tabletop/games — Client-safe game listing
tabletopGamesRouter.get('/api/tabletop/games', (c) => {
  const games = getGameCache().map(toClientGameEntry);
  return c.json(games);
});

// GET /api/tabletop/games/:id/raw — Raw unnormalized JSON + mapped asset URLs
tabletopGamesRouter.get('/api/tabletop/games/:id/raw', async (c) => {
  const gameId = c.req.param('id');
  const entry = getGameCache().find((g) => g.id === gameId);

  if (!entry) {
    return c.json({ error: 'Game not found' }, 404);
  }

  const template = await readTemplate(entry.id);
  let rawJson: string;
  try {
    rawJson = template ?? (await fs.promises.readFile(entry.jsonPath, 'utf-8'));
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: `Failed to read game file: ${msg}` }, 500);
  }

  const client = mediaClient(c);
  const assetMap: Record<string, string> = {};

  if (entry.assetsDir && fs.existsSync(entry.assetsDir)) {
    try {
      const assetFiles = await fg('**/*', {
        cwd: entry.assetsDir,
        absolute: true,
        onlyFiles: true,
      });

      for (const absPath of assetFiles) {
        const fileName = path.basename(absPath);
        const relToAssets = path.relative(entry.assetsDir, absPath).replace(/\\/g, '/');
        const url = clientMediaUrl(client, absPath);

        assetMap[`/assets/${fileName}`] = url;
        assetMap[`assets/${fileName}`] = url;
        assetMap[fileName] = url;

        if (relToAssets !== fileName) {
          assetMap[`/assets/${relToAssets}`] = url;
          assetMap[`assets/${relToAssets}`] = url;
          assetMap[relToAssets] = url;
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`[TabletopGames] Error reading assets for game ${entry.id}:`, msg);
    }
  }

  const response: TabletopRawResponse = {
    id: entry.id,
    rawJson: withClientMedia(rawJson, client),
    assetMap,
    template: template !== null,
  };

  return c.json(response);
});

// GET /api/tabletop/status — Scanner & server status
tabletopGamesRouter.get('/api/tabletop/status', (c) => {
  const localIp = getLocalIp();
  return c.json({
    scanning: isScanning(),
    gameCount: getGameCache().length,
    publicUrl: cloudflareTunnel.getUrl(),
    localUrl: `http://${localIp}:${serverConfig.port}`,
    permissions: {
      saveStates: hasPermission(c, 'allowTabletopSaves'),
      saveTemplates: hasPermission(c, 'allowTabletopTemplates'),
    },
  });
});

// POST /api/tabletop/games/refresh — Reads the folders again; answers when the new list is there (#2272)
tabletopGamesRouter.post('/api/tabletop/games/refresh', async (c) => {
  try {
    await rescanGames();
    return c.json({ message: 'Scan finished' });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: `Scan failed: ${msg}` }, 500);
  }
});
