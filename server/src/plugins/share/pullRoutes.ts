import type { Context, Hono } from 'hono';
import type { HonoEnv } from '../../core/types';
import { requireAuth, requireMasterToken } from '../../core/auth';
import { readJsonObject } from '../../utils/body';
import { isShareItemKind } from './manifest';
import { PullError } from './pullClient';
import type { PullManager, PullSelection } from './pullManager';

const parseSelection = (raw: unknown): PullSelection[] =>
  Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
        .filter((s) => s && typeof s.id === 'string' && isShareItemKind(String(s.kind)))
        .map((s) => ({ kind: s.kind as PullSelection['kind'], id: s.id as string }))
    : [];

/**
 * The pulling side of a library share (TWO-HOSTS slice 8), owner only (master token or
 * management key): `POST /api/share/pull/connect` `{ address, code }`,
 * `GET /api/share/pull/manifest`, `POST /api/share/pull/start` `{ items: [{ kind, id }] }`,
 * `GET /api/share/pull/status`, `POST /api/share/pull/cancel`, `POST /api/share/pull/disconnect`.
 */
export function registerSharePullRoutes(app: Hono<HonoEnv>, manager: PullManager): void {
  app.use('/api/share/pull/*', requireAuth, requireMasterToken);

  /** Errors the owner can act on are 400 with their text; anything else is a server error. */
  const guarded = async (c: Context<HonoEnv>, work: () => Promise<unknown>) => {
    try {
      return c.json((await work()) as object);
    } catch (e: unknown) {
      if (e instanceof PullError) return c.json({ error: e.message }, 400);
      throw e;
    }
  };

  app.post('/api/share/pull/connect', async (c) => {
    const body = await readJsonObject<{ address: unknown; code: unknown }>(c);
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!address || !code) return c.json({ error: 'address and code are required' }, 400);
    return guarded(c, () => manager.connect(address, code));
  });

  app.get('/api/share/pull/manifest', (c) =>
    guarded(c, async () => ({ items: await manager.list() })),
  );

  app.post('/api/share/pull/start', async (c) => {
    const body = await readJsonObject<{ items: unknown }>(c);
    return guarded(c, () => manager.start(parseSelection(body.items)));
  });

  app.get('/api/share/pull/status', (c) => c.json(manager.status()));
  app.post('/api/share/pull/cancel', (c) => c.json(manager.cancel()));
  app.post('/api/share/pull/disconnect', (c) => c.json(manager.disconnect()));
}
