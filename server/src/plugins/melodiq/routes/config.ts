import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { serverConfig } from '../../../config';
import { scanSongs } from '../services/scanner';
import { usdbLogin, setUsdbSessionCookie } from '../services/usdb';
import { auditFolders } from '../../../core/audit';
import { requireMasterToken } from '../middleware/auth';
import { readJsonObject } from '../../../utils/body';
import { resolveSecurePath } from '../../../utils/helpers';
import { checkDataFolders, warnUnmountedDataFolders } from '../../../core/dataFolders';
import type { HonoEnv } from '../../../core/types';

export const configRouter = new Hono<HonoEnv>();

// --- DIRECTORIES ---
// Changing server settings needs the master token or a management key (like tabletop's config).
configRouter.use(
  '/api/config/directories',
  auditFolders('songs', () => serverConfig.directories),
);

configRouter.get('/api/config/directories', (c) => {
  return c.json(serverConfig.directories);
});

configRouter.post('/api/config/directories', requireMasterToken, async (c) => {
  const body = await readJsonObject<{ path?: string }>(c);
  const newPath = body.path;
  if (newPath && fs.existsSync(newPath)) {
    serverConfig.addDirectory(newPath);
    warnUnmountedDataFolders([{ kind: 'library', path: newPath }]);
    scanSongs();
    return c.json(serverConfig.directories);
  } else {
    return c.json({ error: 'Invalid path' }, 400);
  }
});

configRouter.delete('/api/config/directories', requireMasterToken, async (c) => {
  const body = await readJsonObject<{ path?: string }>(c);
  if (body.path) {
    serverConfig.removeDirectory(body.path);
    scanSongs();
  }
  return c.json(serverConfig.directories);
});

// --- DIRECTORY BROWSER ---
configRouter.get('/api/browse', requireMasterToken, (c) => {
  const queryPath = c.req.query('path') || os.homedir();
  try {
    const safePath =
      resolveSecurePath(queryPath, [os.homedir(), ...serverConfig.directories]) || queryPath;
    if (safePath !== queryPath || !fs.existsSync(queryPath))
      return c.json({ error: 'Path not found or access denied' }, 403);
    const entries = fs.readdirSync(safePath, { withFileTypes: true });
    const dirs = entries
      .filter((dirent) => dirent.isDirectory() && !dirent.name.startsWith('.'))
      .map((dirent) => dirent.name);

    const parent = path.resolve(safePath, '..');
    if (parent !== path.resolve(safePath)) {
      dirs.unshift('..');
    }

    return c.json({ current: path.resolve(queryPath), dirs });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 500);
  }
});

// --- DOWNLOAD DIRECTORY ---
configRouter.get('/api/config/download-dir', (c) => {
  return c.json({ downloadDir: serverConfig.downloadDir || serverConfig.directories[0] || null });
});

configRouter.post('/api/config/download-dir', requireMasterToken, async (c) => {
  const body = await readJsonObject<{ dir?: string; path?: string }>(c);
  const dir = body.dir || body.path;
  if (!dir || !fs.existsSync(dir)) return c.json({ error: 'Directory does not exist' }, 400);
  serverConfig.downloadDir = dir;
  warnUnmountedDataFolders([{ kind: 'download', path: dir }]);
  return c.json({ downloadDir: serverConfig.downloadDir });
});

// --- DATA FOLDERS (#942) ---
// Folders that are not on a Docker volume: their files are lost when the container is recreated.
configRouter.get('/api/config/data-folders', (c) => {
  return c.json(checkDataFolders(serverConfig.dataFolders));
});

// --- PREFERENCES ---
configRouter.get('/api/config/preferences', (c) => {
  return c.json({
    defaultDownloadMode: serverConfig.defaultDownloadMode || 'stream',
    autoVocalSeparation: Boolean(serverConfig.autoVocalSeparation),
  });
});

configRouter.post('/api/config/preferences', requireMasterToken, async (c) => {
  const body = await readJsonObject<{
    defaultDownloadMode?: 'stream' | 'mp4' | 'none';
    autoVocalSeparation?: boolean;
  }>(c);
  if (body.defaultDownloadMode) {
    serverConfig.defaultDownloadMode = body.defaultDownloadMode;
  }
  if (typeof body.autoVocalSeparation === 'boolean') {
    serverConfig.autoVocalSeparation = body.autoVocalSeparation;
  }
  return c.json({ ok: true });
});

// --- USDB CREDENTIALS ---
configRouter.get('/api/config/usdb-credentials', (c) => {
  return c.json({
    username: serverConfig.usdbUsername || '',
    hasPassword: Boolean(serverConfig.usdbPassword),
  });
});

configRouter.post('/api/config/usdb-credentials', requireMasterToken, async (c) => {
  const body = await readJsonObject<{ username?: string; password?: string }>(c);
  const { username, password } = body;
  if (!username) return c.json({ error: 'username required' }, 400);

  let finalPassword = password;
  if (password === '********' || !password) {
    finalPassword = serverConfig.usdbPassword || undefined;
  }

  try {
    const testCookie = await usdbLogin(username, finalPassword);
    setUsdbSessionCookie(testCookie);
    serverConfig.setUsdbCredentials(username, finalPassword);
    return c.json({ ok: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 400);
  }
});
