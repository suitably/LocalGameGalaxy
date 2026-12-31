import type { Hono, MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../core/types';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { audit, clientIdOf } from '../../core/audit';
import { FailureLimiter } from '../../core/pairing';
import { readJsonObject } from '../../utils/body';
import type { GrantStore } from './grants';
import type { ShareStore } from './store';

/**
 * Remembered devices (ADR-0015 decision 4, amendment).
 *
 * Owner (master token or management key): `GET /api/share/grants`,
 * `DELETE /api/share/grants/:id` (revoke).
 * Remembered device (LAN only): `GET /api/share/host` → this server's id, so that the device
 * sends its secret only to the server it knows; `POST /api/share/session` `{ id, secret }` →
 * a share token, as `redeem` gives one.
 */
export function registerGrantRoutes(
  app: Hono<HonoEnv>,
  store: ShareStore,
  grants: GrantStore,
  lanOnly: MiddlewareHandler<HonoEnv>,
): void {
  const limiter = new FailureLimiter();

  app.get('/api/share/grants', requireAuth, requireMasterToken, (c) =>
    c.json({ grants: grants.list() }),
  );

  app.delete('/api/share/grants/:id', requireAuth, requireMasterToken, (c) => {
    const id = c.req.param('id');
    if (!grants.revoke(id)) return c.json({ error: 'Device not found' }, 404);
    store.closeSession(id);
    audit('share.revoked', c, { grant: id });
    return c.json({ grants: grants.list() });
  });

  app.get('/api/share/host', lanOnly, (c) => c.json({ serverId: grants.serverId() }));

  app.post('/api/share/session', lanOnly, async (c) => {
    c.header('Cache-Control', 'no-store');
    const address = clientIdOf(c);
    if (limiter.blocked(address)) {
      return c.json({ error: 'Too many attempts. Try again later.' }, 429);
    }
    const body = await readJsonObject<{ id: unknown; secret: unknown }>(c);
    const grant =
      typeof body.id === 'string' && typeof body.secret === 'string'
        ? grants.use(body.id, body.secret)
        : null;
    if (!grant?.scopes.includes('pull')) {
      limiter.fail(address);
      audit('share.refused', c);
      return c.json({ error: 'This device is not remembered here.' }, 401);
    }
    limiter.clear(address);
    audit('share.connected', c, { device: grant.name, grant: grant.id });
    return c.json(store.openSession(grant.id, address));
  });
}
