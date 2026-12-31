import { Hono } from 'hono';
import path from 'node:path';
import { serverConfig } from '../../../config';
import { auditFolders } from '../../../core/audit';
import { scanGames } from '../services/scanner';
import { warnUnmountedDataFolders } from '../../../core/dataFolders';
import { readJsonObject } from '../../../utils/body';
import { existingFolder } from '../../../utils/existingFolder';
import type { HonoEnv } from '../../../core/types';

export const tabletopConfigRouter = new Hono<HonoEnv>();

tabletopConfigRouter.use(
  '/api/tabletop/config/directories',
  auditFolders('tabletop', () => serverConfig.tabletopDirectories),
);

// GET /api/tabletop/config — List configured tabletop directories
tabletopConfigRouter.get('/api/tabletop/config', (c) => {
  return c.json({ directories: serverConfig.tabletopDirectories });
});

// POST /api/tabletop/config/directories — Add directory and trigger scan
tabletopConfigRouter.post('/api/tabletop/config/directories', async (c) => {
  const body = await readJsonObject(c);
  const folder = await existingFolder(body.path);
  if (folder.error !== undefined) return c.json({ error: folder.error }, 400);

  serverConfig.addTabletopDirectory(folder.path);
  warnUnmountedDataFolders([{ kind: 'tabletop', path: folder.path }]);
  scanGames();
  return c.json({ success: true, directories: serverConfig.tabletopDirectories });
});

// DELETE /api/tabletop/config/directories — Remove directory and trigger scan
tabletopConfigRouter.delete('/api/tabletop/config/directories', async (c) => {
  const body = await readJsonObject(c);
  const rawPath = typeof body.path === 'string' ? body.path.trim() : '';

  if (!rawPath) {
    return c.json({ error: 'Path is required' }, 400);
  }

  const resolved = path.resolve(rawPath);
  // Match either exact string or resolved path
  const existing = serverConfig.tabletopDirectories.find(
    (d) => d === rawPath || path.resolve(d) === resolved,
  );

  if (existing) {
    serverConfig.removeTabletopDirectory(existing);
  } else {
    serverConfig.removeTabletopDirectory(rawPath);
  }

  scanGames();
  return c.json({ success: true, directories: serverConfig.tabletopDirectories });
});
