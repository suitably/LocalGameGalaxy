import type { Hono } from 'hono';
import type { HonoEnv } from '../../core/types';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { audit } from '../../core/audit';
import { readJsonObject } from '../../utils/body';
import type { HostPairing } from './pairing';
import type { ShareStore } from './store';

/**
 * Remembered devices (ADR-0015 decision 4, amendment), owner only (master token or management
 * key): `GET /api/share/grants` (each device with the state of its fingerprint),
 * `POST /api/share/grants/:id/confirm` `{ check }` (the codes were equal),
 * `PUT /api/share/grants/:id` `{ process }` (may it ask for vocal separation),
 * `DELETE /api/share/grants/:id` (revoke). What the device itself may call is on the TLS port.
 */
export function registerGrantRoutes(
  app: Hono<HonoEnv>,
  store: ShareStore,
  pairing: HostPairing,
  /** The device may no longer ask for processing: its open requests end. */
  endProcessing: (grantId: string) => Promise<void>,
): void {
  const devices = () => ({ grants: pairing.devices() });

  app.get('/api/share/grants', requireAuth, requireMasterToken, (c) => c.json(devices()));

  app.post('/api/share/grants/:id/confirm', requireAuth, requireMasterToken, async (c) => {
    const id = c.req.param('id');
    const { check } = await readJsonObject<{ check: unknown }>(c);
    const replaced = typeof check === 'string' ? await pairing.confirm(id, check) : null;
    if (!replaced) {
      return c.json({ error: 'This check code is no longer waiting. Pair the device again.' }, 409);
    }
    for (const old of replaced) {
      store.closeShareOf(old);
      await endProcessing(old);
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
    store.closeShareOf(id);
    await endProcessing(id);
    audit('share.revoked', c, { grant: id });
    return c.json(devices());
  });
}
