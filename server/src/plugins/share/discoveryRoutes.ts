import type { Hono } from 'hono';
import { audit } from '../../core/audit';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { hostDiscovery, type HostDiscovery } from '../../core/discovery/discovery';
import { trustStore, type TrustStore } from '../../core/hostLink/trustStore';
import type { HonoEnv } from '../../core/types';
import { readJsonObject } from '../../utils/body';

/**
 * Hosts on this network, owner only (master token or management key):
 * `GET /api/share/discovery` asks the network and answers what was heard so far,
 * `PUT /api/share/discovery` `{ announce }` turns this host's own announcement on or off.
 * `address` is the plain port, what is typed to connect with a code. A paired host shows the name
 * stored at its pairing; everything else is what a record claims.
 */
export function registerDiscoveryRoutes(
  app: Hono<HonoEnv>,
  discovery: HostDiscovery = hostDiscovery,
  trust: TrustStore = trustStore,
): void {
  app.use('/api/share/discovery', requireAuth, requireMasterToken);

  const state = () => {
    const pinned = trust.list().filter((h) => !h.pending);
    return {
      available: discovery.running,
      // without the port for paired hosts there is nothing to announce
      canAnnounce: discovery.canAnnounce,
      announce: discovery.announces,
      hosts: discovery.list().map(({ fingerprint, name, address, plainPort }) => {
        const paired = pinned.find((h) => h.fingerprint === fingerprint);
        return {
          name: paired?.name ?? name,
          address: `${address}:${plainPort}`,
          paired: !!paired,
        };
      }),
    };
  };

  app.get('/api/share/discovery', (c) => {
    discovery.search();
    c.header('Cache-Control', 'no-store');
    return c.json(state());
  });

  app.put('/api/share/discovery', async (c) => {
    const { announce } = await readJsonObject<{ announce: unknown }>(c);
    if (typeof announce !== 'boolean')
      return c.json({ error: 'announce must be true or false' }, 400);
    await discovery.setAnnounce(announce);
    audit('share.announce', c, { announce: announce ? 'on' : 'off' });
    return c.json(state());
  });
}
