import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { serverConfig } from '../../../config';
import { existingFolder } from '../../../utils/existingFolder';
import { scanSongs } from '../services/scanner';
import { usdbLogin, setUsdbSessionCookie } from '../services/usdb';
import { auditFolders } from '../../../core/audit';
import { requireMasterToken } from '../middleware/auth';
import { readJsonObject } from '../../../utils/body';
import { checkDataFolders, warnUnmountedDataFolders } from '../../../core/dataFolders';
import type { HonoEnv } from '../../../core/types';

export const configRouter = new Hono<HonoEnv>();

const ENV_DIRECTORY =
  'This folder is set by the server environment (MUSIC_DIR, DIRECTORIES or the default music folder) and cannot be removed here';

const DOWNLOAD_MODES = ['stream', 'mp4', 'none'] as const;
type DownloadMode = (typeof DOWNLOAD_MODES)[number];
const isDownloadMode = (value: unknown): value is DownloadMode =>
  DOWNLOAD_MODES.some((mode) => mode === value);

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
  const folder = await existingFolder(body.path);
  if (folder.error !== undefined) return c.json({ error: folder.error }, 400);
  serverConfig.addDirectory(folder.path);
  warnUnmountedDataFolders([{ kind: 'library', path: folder.path }]);
  scanSongs();
  return c.json(serverConfig.directories);
});

configRouter.delete('/api/config/directories', requireMasterToken, async (c) => {
  const body = await readJsonObject<{ path?: string }>(c);
  if (typeof body.path === 'string' && body.path) {
    const target = path.resolve(body.path);
    if (serverConfig.isEnvDirectory(target)) return c.json({ error: ENV_DIRECTORY }, 409);
    // Entries of older versions can be relative or end with a slash.
    const existing = serverConfig.directories.find((dir) => path.resolve(dir) === target);
    if (existing) {
      serverConfig.removeDirectory(existing);
      scanSongs();
    }
  }
  return c.json(serverConfig.directories);
});

// --- DIRECTORY BROWSER ---
// The whole file system on purpose: who may call this may also add any folder as a library.
configRouter.get('/api/browse', requireMasterToken, (c) => {
  const current = path.resolve(c.req.query('path') || os.homedir());
  try {
    const dirs = fs
      .readdirSync(current, { withFileTypes: true })
      .filter((dirent) => dirent.isDirectory() && !dirent.name.startsWith('.'))
      .map((dirent) => dirent.name);
    if (path.dirname(current) !== current) dirs.unshift('..');
    return c.json({ current, dirs });
  } catch (e: unknown) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return c.json({ error: 'Folder not found' }, 404);
    if (code === 'ENOTDIR') return c.json({ error: 'Not a folder' }, 400);
    if (code === 'EACCES' || code === 'EPERM') {
      return c.json({ error: 'The server may not read this folder' }, 403);
    }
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
  const folder = await existingFolder(body.dir || body.path);
  if (folder.error !== undefined) return c.json({ error: folder.error }, 400);
  serverConfig.downloadDir = folder.path;
  warnUnmountedDataFolders([{ kind: 'download', path: folder.path }]);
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
    defaultDownloadMode?: unknown;
    autoVocalSeparation?: boolean;
  }>(c);
  const mode = body.defaultDownloadMode ?? undefined;
  if (mode !== undefined) {
    if (!isDownloadMode(mode)) {
      return c.json({ error: `defaultDownloadMode must be ${DOWNLOAD_MODES.join(', ')}` }, 400);
    }
    serverConfig.defaultDownloadMode = mode;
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
