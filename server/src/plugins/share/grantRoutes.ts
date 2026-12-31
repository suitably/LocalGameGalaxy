import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../core/types';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { audit, clientIdOf } from '../../core/audit';
import { FailureLimiter } from '../../core/pairing';
import { readJsonObject } from '../../utils/body';
import type { HostPairing } from './pairing';
import type { ShareStore } from './store';

/**
 * Remembered devices (ADR-0015 decision 4, amendment).
 *
 * Owner (master token or management key): `GET /api/share/grants` (each device with the state of
 * its fingerprint), `POST /api/share/grants/:id/confirm` `{ check }` (the codes were equal),
 * `PUT /api/share/grants/:id` `{ process }` (may it ask for vocal separation),
 * `DELETE /api/share/grants/:id` (revoke).
 * Remembered device (LAN only): `GET /api/share/host` → this server's id, so that the device
 * sends its secret only to the server it knows; `POST /api/share/session` `{ id, secret }` →
 * a share token, as `redeem` gives one; `POST /api/share/link` `{ id, secret }` → whether the
 * pairing is confirmed.
 */
export function registerGrantRoutes(
  app: Hono<HonoEnv>,
  store: ShareStore,
  pairing: HostPairing,
  lanOnly: MiddlewareHandler<HonoEnv>,
  /** The device may no longer ask for processing: its open requests end. */
  endProcessing: (grantId: string) => Promise<void>,
): void {
  const limiter = new FailureLimiter();
  const { grants } = pairing;
  const devices = () => ({ grants: pairing.devices(), linkAvailable: !!pairing.ownFingerprint() });

  app.get('/api/share/grants', requireAuth, requireMasterToken, (c) => c.json(devices()));

  app.post('/api/share/grants/:id/confirm', requireAuth, requireMasterToken, async (c) => {
    const id = c.req.param('id');
    const { check } = await readJsonObject<{ check: unknown }>(c);
    if (typeof check !== 'string' || !(await pairing.confirm(id, check))) {
      return c.json({ error: 'This check code is no longer waiting. Pair the device again.' }, 409);
    }
    audit('share.link_confirmed', c, { grant: id });
    return c.json(devices());
  });

  app.put('/api/share/grants/:id', requireAuth, requireMasterToken, async (c) => {
    const id = c.req.param('id');
    const { process } = await readJsonObject<{ process: unknown }>(c);
    if (typeof process !== 'boolean')
      return c.json({ error: 'process must be true or false' }, 400);
    if (!(await pairing.setScope(id, 'process', process))) {
      return c.json({ error: 'Device not found' }, 404);
    }
    if (!process) await endProcessing(id);
    audit(process ? 'share.process_allowed' : 'share.process_denied', c, { grant: id });
    return c.json(devices());
  });

  app.delete('/api/share/grants/:id', requireAuth, requireMasterToken, async (c) => {
    const id = c.req.param('id');
    if (!(await pairing.revoke(id))) return c.json({ error: 'Device not found' }, 404);
    store.closeSession(id);
    await endProcessing(id);
    audit('share.revoked', c, { grant: id });
    return c.json(devices());
  });

  app.get('/api/share/host', lanOnly, (c) => c.json({ serverId: grants.serverId() }));

  /** The grant of the id and secret in the body, or the answer that refuses it. */
  const holder = async (c: Context<HonoEnv>) => {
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
    return grant;
  };

  app.post('/api/share/session', lanOnly, async (c) => {
    const grant = await holder(c);
    if (grant instanceof Response) return grant;
    audit('share.connected', c, { device: grant.name, grant: grant.id });
    return c.json(store.openSession(grant.id, clientIdOf(c)));
  });

  // whether the owner has confirmed the check code; the code itself is not sent
  app.post('/api/share/link', lanOnly, async (c) => {
    const grant = await holder(c);
    if (grant instanceof Response) return grant;
    return c.json({ state: pairing.status('caller', grant.id).state });
  });
}
