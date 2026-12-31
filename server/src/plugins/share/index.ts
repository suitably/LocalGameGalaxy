import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../core/types';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { audit, clientIdOf } from '../../core/audit';
import { sanitizeDeviceLabel } from '../../core/pairing';
import { serverConfig } from '../../config';
import { readJsonObject } from '../../utils/body';
import { streamFile } from '../../utils/fileStream';
import { getLocalIp } from '../../utils/lanInterface';
import { isForwarded, isLanAddress } from './lan';
import { buildManifest, describeItem, isShareItemKind, resolveItemFile } from './manifest';
import type { ShareStore } from './store';

const LAN_ONLY = 'Library sharing works only on the local network, without a proxy or tunnel.';

/** What the other device enters to reach this server: its LAN address and port. */
const lanAddress = (): string => `${getLocalIp()}:${serverConfig.port}`;

/** `Authorization: Bearer` only: a share token never travels in a URL (logs, history). */
const bearerOf = (c: Context<HonoEnv>): string | null => {
  const match = /^Bearer\s+(\S+)$/i.exec(c.req.header('Authorization') ?? '');
  return match ? match[1] : null;
};

/**
 * Library sharing, server to server (ADR-0015 decision 4, TWO-HOSTS slice 7).
 *
 * Owner (master token or management key): `POST /api/share/open` → one-time code,
 * `GET /api/share/status`, `POST /api/share/close`.
 * Other device (LAN only): `POST /api/share/redeem` trades the code for a share token; with it
 * `GET /api/share/manifest`, `GET /api/share/items/:kind/:id` (files with hashes) and
 * `GET /api/share/items/:kind/:id/file?name=` (ranged). Read-only: there is no route that writes.
 */
export function registerShareRoutes(app: Hono<HonoEnv>, store: ShareStore): void {
  const lanOnly: MiddlewareHandler<HonoEnv> = async (c, next) => {
    if (isForwarded((name) => c.req.header(name)) || !isLanAddress(clientIdOf(c))) {
      return c.json({ error: LAN_ONLY }, 403);
    }
    return next();
  };

  const requireShare: MiddlewareHandler<HonoEnv> = async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (!store.allows(bearerOf(c), clientIdOf(c))) {
      return c.json({ error: 'No library share for this device, or it has ended.' }, 401);
    }
    return next();
  };

  app.post('/api/share/open', requireAuth, requireMasterToken, (c) => {
    c.header('Cache-Control', 'no-store');
    const share = store.open();
    audit('share.opened', c);
    return c.json({ ...share, address: lanAddress() });
  });

  app.get('/api/share/status', requireAuth, requireMasterToken, (c) =>
    c.json({ ...store.status(), address: lanAddress() }),
  );

  app.post('/api/share/close', requireAuth, requireMasterToken, (c) => {
    store.close();
    audit('share.closed', c);
    return c.json(store.status());
  });

  app.post('/api/share/redeem', lanOnly, async (c) => {
    c.header('Cache-Control', 'no-store');
    // an unreadable body counts as an empty (invalid) code below
    const body = await readJsonObject<{ code: unknown; name: unknown }>(c);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const device = sanitizeDeviceLabel(body.name) || 'Device';
    const result = store.redeem(code, clientIdOf(c), device);
    if (!result.ok) {
      audit(result.reason === 'rate_limited' ? 'share.rate_limited' : 'share.refused', c);
      return result.reason === 'rate_limited'
        ? c.json({ error: 'Too many attempts. Try again later.' }, 429)
        : c.json({ error: 'Invalid or expired share code.' }, 401);
    }
    audit('share.redeemed', c, { device });
    return c.json({ token: result.token, expiresAt: result.expiresAt });
  });

  app.get('/api/share/manifest', lanOnly, requireShare, async (c) =>
    c.json({ expiresAt: store.status().expiresAt, items: await buildManifest() }),
  );

  app.get('/api/share/items/:kind/:id', lanOnly, requireShare, async (c) => {
    const kind = c.req.param('kind');
    const detail = isShareItemKind(kind) ? await describeItem(kind, c.req.param('id')) : null;
    return detail ? c.json(detail) : c.json({ error: 'Item not found' }, 404);
  });

  app.get('/api/share/items/:kind/:id/file', lanOnly, requireShare, async (c) => {
    const kind = c.req.param('kind');
    const name = c.req.query('name');
    if (!isShareItemKind(kind) || !name) return c.json({ error: 'Item not found' }, 404);
    // the name must be one the manifest lists; it is never used as a path
    const file = await resolveItemFile(kind, c.req.param('id'), name);
    if (!file) return c.json({ error: 'File not found' }, 404);
    if (file.content) {
      // the whole text, also for a range: the other server then replaces its partial file
      return c.body(new Uint8Array(file.content), 200, {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
    }
    try {
      return await streamFile(c, file.path, 'application/octet-stream', 'no-store');
    } catch {
      return c.json({ error: 'File not found' }, 404);
    }
  });
}
