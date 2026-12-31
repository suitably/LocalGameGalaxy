import os from 'node:os';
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
import { grantStore, type GrantStore } from './grants';
import { registerGrantRoutes } from './grantRoutes';
import { HostPairing } from './pairing';
import type { ShareStore } from './store';
import { ProcessService, processService } from './process/service';
import { registerProcessRoutes } from './process/routes';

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
 * Owner (master token or management key): `POST /api/share/open` `{ remember? }` → one-time code,
 * `GET /api/share/status`, `POST /api/share/close`.
 * Other device (LAN only): `POST /api/share/redeem` trades the code for a share token; with it
 * `GET /api/share/manifest`, `GET /api/share/items/:kind/:id` (files with hashes) and
 * `GET /api/share/items/:kind/:id/file?name=` (ranged). Read-only: there is no route that writes.
 * Remembered devices: `./grantRoutes`. Separation for a remembered device: `./process/routes`.
 */
export function registerShareRoutes(
  app: Hono<HonoEnv>,
  store: ShareStore,
  grants: GrantStore = grantStore,
  processing: ProcessService = processService,
  pairing: HostPairing = new HostPairing(grants),
): void {
  const lanOnly: MiddlewareHandler<HonoEnv> = async (c, next) => {
    if (isForwarded((name) => c.req.header(name)) || !isLanAddress(clientIdOf(c))) {
      return c.json({ error: LAN_ONLY }, 403);
    }
    return next();
  };

  const requireShare: MiddlewareHandler<HonoEnv> = async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const token = bearerOf(c);
    const grant = store.sessionGrant(token, clientIdOf(c));
    if (!store.allows(token, clientIdOf(c)) && !(grant && grants.has(grant, 'pull'))) {
      return c.json({ error: 'No library share for this device, or it has ended.' }, 401);
    }
    return next();
  };

  app.post('/api/share/open', requireAuth, requireMasterToken, async (c) => {
    c.header('Cache-Control', 'no-store');
    const body = await readJsonObject<{ remember: unknown }>(c);
    const remember = body.remember === true;
    const share = store.open(remember);
    audit('share.opened', c, remember ? { remember: 'yes' } : {});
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
    const body = await readJsonObject<{
      code: unknown;
      name: unknown;
      deviceId: unknown;
      fingerprint: unknown;
    }>(c);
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
    // only a puller that can keep a grant sends its id; an older one gets none
    const deviceId = sanitizeDeviceLabel(body.deviceId);
    const before = deviceId ? grants.idOf(deviceId) : null;
    const issued = result.remember && deviceId ? grants.issue(device, deviceId) : undefined;
    // also a device remembered earlier: revoking it ends this share too
    const held = issued?.id ?? before;
    if (held) store.notePeerGrant(held);
    let grant;
    if (issued) {
      // a new grant replaces the device's old one, with its fingerprint
      if (before) await pairing.dropCaller(before);
      // the code is used up: a fingerprint that cannot be stored costs only the pairing
      const link = await pairing
        .offer({ id: issued.id, name: device, scopes: issued.scopes }, body.fingerprint)
        .catch(() => {
          console.warn('[Share] The fingerprint could not be stored.');
          return undefined;
        });
      grant = { ...issued, name: os.hostname().slice(0, 60), link };
      audit('share.remembered', c, { device, grant: issued.id });
    }
    return c.json({ token: result.token, expiresAt: result.expiresAt, grant });
  });

  registerGrantRoutes(app, store, pairing, lanOnly, (id) => processing.endGrant(id));
  registerProcessRoutes(app, store, grants, processing, lanOnly);

  // cheap, so that a device can notice that this server is gone or no longer lets it read
  app.get('/api/share/ping', lanOnly, requireShare, (c) => c.json({ ok: true }));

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
