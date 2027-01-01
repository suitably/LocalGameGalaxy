import type { Context, Hono } from 'hono';
import type { HonoEnv } from '../../core/types';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { readJsonObject } from '../../utils/body';
import { isShareItemKind } from './manifest';
import { cutPairedShares, openPairedShare } from './pairedShare';
import { PullError, UnreachableError } from './pullClient';
import type { HostPairing } from './pairing';
import type { PullManager, PullSelection } from './pullManager';

const parseSelection = (raw: unknown): PullSelection[] =>
  Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
        .filter((s) => s && typeof s.id === 'string' && isShareItemKind(String(s.kind)))
        .map((s) => ({
          kind: s.kind as PullSelection['kind'],
          id: s.id as string,
          ...(s.stems === 'add' || s.stems === 'replace' ? { stems: s.stems } : {}),
          ...(s.lyrics === true ? { lyrics: true as const } : {}),
        }))
    : [];

/**
 * The pulling side of a library share (TWO-HOSTS slice 8), owner only (master token or
 * management key): `POST /api/share/pull/connect` `{ address, code, remember? }` or
 * `{ hostId, address? }`, `POST /api/share/pull/hosts/:id/confirm` `{ check }` (the user saw the
 * same code on both devices; until then the host is not used),
 * `GET /api/share/pull/hosts` (with the state of each pinned fingerprint and whether the host
 * was away); connecting to a host that is away answers the status with `away: true`,
 * `DELETE /api/share/pull/hosts/:id` (forget a remembered host),
 * `GET /api/share/pull/manifest`, `GET /api/share/pull/stems` (songs here whose stems the other
 * host has), `GET /api/share/pull/lyrics` (songs here with the same recording and other lyrics
 * there), `POST /api/share/pull/start`
 * `{ items: [{ kind, id, stems?: 'add' | 'replace', lyrics?: true }] }`,
 * `GET /api/share/pull/status`, `POST /api/share/pull/cancel`, `POST /api/share/pull/disconnect`.
 */
export function registerSharePullRoutes(
  app: Hono<HonoEnv>,
  manager: PullManager,
  pairing: HostPairing,
): void {
  app.use('/api/share/pull/*', requireAuth, requireMasterToken);

  /** Errors the owner can act on are 400 with their text; anything else is a server error. */
  const guarded = async (c: Context<HonoEnv>, work: () => Promise<unknown>) => {
    try {
      return c.json((await work()) as object);
    } catch (e: unknown) {
      if (e instanceof PullError) return c.json({ error: e.message, code: e.code }, 400);
      throw e;
    }
  };

  app.post('/api/share/pull/connect', async (c) => {
    const body = await readJsonObject<{
      address: unknown;
      code: unknown;
      hostId: unknown;
      remember: unknown;
    }>(c);
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const { hostId } = body;
    if (typeof hostId === 'string') {
      // a device that is away is a state, not an error
      return guarded(c, async () => {
        try {
          return await manager.connectRemembered(hostId, address);
        } catch (e: unknown) {
          if (e instanceof UnreachableError) return { ...manager.status(), away: true };
          throw e;
        }
      });
    }
    if (!address || !code) return c.json({ error: 'address and code are required' }, 400);
    return guarded(c, () => manager.connect(address, code, pairing, body.remember === true));
  });

  // no state while this host cannot be paired: pairing again would not help
  const devices = () => {
    const available = !!pairing.ownFingerprint();
    return {
      hosts: manager.hosts.list().map((host) => ({
        ...host,
        link: available ? pairing.status('host', host.id) : undefined,
      })),
    };
  };

  app.get('/api/share/pull/hosts', async (c) => {
    // a pairing that waits here may have been refused on the other device
    await Promise.all(
      manager.hosts.list().map(async ({ id }) => {
        if (pairing.status('host', id).state !== 'pending') return;
        // asking drops a refused one; a waiting one stays until it is confirmed here
        await openPairedShare(manager.hosts, id).catch((e: unknown) => {
          if (!(e instanceof PullError)) throw e;
        });
      }),
    );
    return c.json(devices());
  });

  app.post('/api/share/pull/hosts/:id/confirm', async (c) => {
    const { check } = await readJsonObject<{ check: unknown }>(c);
    if (typeof check !== 'string' || !(await pairing.confirmHost(c.req.param('id'), check))) {
      return c.json({ error: 'This check code is no longer waiting. Pair the device again.' }, 409);
    }
    return c.json(devices());
  });

  app.delete('/api/share/pull/hosts/:id', async (c) => {
    const id = c.req.param('id');
    if (!manager.hosts.forget(id)) return c.json({ error: 'Device not found' }, 404);
    await pairing.forgetHost(id);
    cutPairedShares(manager.hosts, id);
    manager.forgot(id);
    return c.json(devices());
  });

  app.put('/api/share/pull/hosts/:id', async (c) => {
    const { showSongs } = await readJsonObject<{ showSongs: unknown }>(c);
    if (typeof showSongs !== 'boolean') {
      return c.json({ error: 'showSongs must be true or false' }, 400);
    }
    return manager.hosts.setShowSongs(c.req.param('id'), showSongs)
      ? c.json({ hosts: manager.hosts.list() })
      : c.json({ error: 'Device not found' }, 404);
  });

  app.get('/api/share/pull/manifest', (c) =>
    guarded(c, async () => ({ items: await manager.list() })),
  );

  app.get('/api/share/pull/stems', (c) => guarded(c, async () => manager.stemOffers()));

  app.get('/api/share/pull/lyrics', (c) => guarded(c, async () => manager.lyricsOffers()));

  app.post('/api/share/pull/start', async (c) => {
    const body = await readJsonObject<{ items: unknown }>(c);
    return guarded(c, () => manager.start(parseSelection(body.items)));
  });

  app.get('/api/share/pull/status', (c) => c.json(manager.status()));
  app.post('/api/share/pull/cancel', (c) => c.json(manager.cancel()));
  app.post('/api/share/pull/disconnect', (c) => c.json(manager.disconnect()));
}
