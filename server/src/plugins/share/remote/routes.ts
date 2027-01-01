import type { Context, Hono } from 'hono';
import path from 'node:path';
import type { HonoEnv } from '../../../core/types';
import { requireAuth, requireMasterToken } from '../../../core/auth';
import { readJsonObject } from '../../../utils/body';
import { scriptGuard } from '../../../utils/fileStream';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { requireMediaAuth } from '../../../plugins/melodiq/middleware/mediaAuth';
import { MIME_MAP } from '../../../plugins/melodiq/routes/media';
import { PullError } from '../pullClient';
import { remoteSongSource } from './clientSongs';
import type { SongDownload } from './download';
import type { RemoteLibrary } from './library';

const PASSED_HEADERS = ['Content-Length', 'Content-Range', 'Accept-Ranges'];

/** `GET /media?remote=<host>&song=<id>&path=<name>`: the file of that device, passed through. */
async function passThrough(c: Context<HonoEnv>, library: RemoteLibrary): Promise<Response> {
  const hostId = c.req.query('remote') ?? '';
  const songId = c.req.query('song') ?? '';
  const name = c.req.query('path') ?? '';
  let res: Response | null;
  try {
    res = await library.openFile(hostId, songId, name, c.req.header('range'), c.req.raw.signal);
  } catch (e: unknown) {
    if (!(e instanceof PullError)) console.warn('[Share] Pass-through failed:', e);
    return c.text('The other device did not answer', 502);
  }
  if (!res) return c.text('File not found', 404);
  const type = MIME_MAP[path.extname(name).toLowerCase()] || 'application/octet-stream';
  const headers: Record<string, string> = {
    'Content-Type': type,
    // an SVG of another library must not run scripts on this origin either
    ...scriptGuard(type),
    // nothing of the other library stays here, also not in the browser's cache
    'Cache-Control': 'no-store',
    // a `.txt` or SVG opened by itself must not run anything on this origin
    'X-Content-Type-Options': 'nosniff',
  };
  for (const header of PASSED_HEADERS) {
    const value = res.headers.get(header);
    if (value) headers[header] = value;
  }
  if (c.req.method === 'HEAD') {
    await res.body?.cancel();
    return c.body(null, res.status as 200, headers);
  }
  return c.newResponse(res.body, res.status as 200, headers);
}

/**
 * The songs of this server's own remembered devices (scope `pull`). Must be registered before the
 * plugins: the song routes and `/media` ask for the other devices through it.
 * `GET /api/share/remote` → which devices are there; `POST /api/share/remote/download`
 * `{ songId }` (master token or management key) copies one such song here.
 */
export function registerRemoteLibrary(
  app: Hono<HonoEnv>,
  library: RemoteLibrary,
  download: SongDownload,
): void {
  const source = remoteSongSource(library);
  for (const route of ['/api/songs', '/api/songs/:id']) {
    app.use(route, async (c, next) => {
      c.set('remoteSongs', source);
      await next();
    });
  }
  app.use('/media', async (c, next) => {
    if (c.req.query('remote') === undefined) return next();
    let response: Response | undefined;
    const denied = await requireMediaAuth(c, async () => {
      response = await passThrough(c, library);
    });
    return response ?? denied;
  });

  app.get('/api/share/remote', requireAuth, async (c) => {
    c.header('Cache-Control', 'no-store');
    await library.refreshWithin(3000);
    return c.json({
      revision: library.revision(),
      devices: library.devices(),
      download: download.state(),
    });
  });

  app.post('/api/share/remote/download', requireAuth, requireMasterToken, async (c) => {
    const { songId } = await readJsonObject<{ songId: unknown }>(c);
    if (typeof songId !== 'string') return c.json({ error: 'songId is required' }, 400);
    try {
      return c.json(await download.start(songId));
    } catch (e: unknown) {
      if (e instanceof PullError) return c.json({ error: e.message }, 400);
      throw e;
    }
  });
}
