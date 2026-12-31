import type { Context, Hono, MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../../core/types';
import { audit, clientIdOf } from '../../../core/audit';
import { readJsonObject } from '../../../utils/body';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { initialScan } from '../../../plugins/melodiq/services/scanner';
import type { GrantStore } from '../grants';
import type { ShareStore } from '../store';
import { parseProcessRequest } from './requestBody';
import { ProcessRefusal, type ProcessService } from './service';

const NOT_ALLOWED =
  'This device may not ask for vocal separation here. Its owner can allow it under "My devices".';

/**
 * Separation for a remembered device (ADR-0015 decision 4, scope `process`), LAN only, with the
 * share token of `POST /api/share/session`: `GET /api/share/process` (may it, and can this
 * server), `POST /api/share/process/requests`, `PUT …/requests/:id/files?name=` (raw body),
 * `POST …/requests/:id/start`, `GET …/requests/:id`, `DELETE …/requests/:id` (cancel).
 */
export function registerProcessRoutes(
  app: Hono<HonoEnv>,
  store: ShareStore,
  grants: GrantStore,
  service: ProcessService,
  lanOnly: MiddlewareHandler<HonoEnv>,
): void {
  /** The grant of the caller's session, or the refusal. A one-time share code is not enough. */
  const grantOf = (c: Context<HonoEnv>): string | null => {
    const token = /^Bearer\s+(\S+)$/i.exec(c.req.header('Authorization') ?? '')?.[1] ?? null;
    const grant = store.sessionGrant(token, clientIdOf(c));
    return grant && grants.has(grant, 'pull') ? grant : null;
  };

  const answer = async (
    c: Context<HonoEnv>,
    needsScope: boolean,
    work: (grant: string) => Promise<object> | object,
  ) => {
    c.header('Cache-Control', 'no-store');
    const grant = grantOf(c);
    if (!grant) return c.json({ error: 'This device is not remembered here.' }, 401);
    if (needsScope && !grants.has(grant, 'process')) return c.json({ error: NOT_ALLOWED }, 403);
    try {
      // the songs must be known before a request is judged by them
      await initialScan();
      return c.json(await work(grant));
    } catch (e: unknown) {
      if (e instanceof ProcessRefusal) return c.json({ error: e.message }, e.status);
      throw e;
    }
  };

  app.get('/api/share/process', lanOnly, (c) =>
    answer(c, false, (grant) => service.capability(grants.has(grant, 'process'))),
  );

  app.post('/api/share/process/requests', lanOnly, (c) =>
    answer(c, true, async (grant) => {
      const body = parseProcessRequest(await readJsonObject<Record<string, unknown>>(c));
      if (typeof body === 'string') throw new ProcessRefusal(body, 400);
      const view = await service.create(grant, body);
      audit('share.process_requested', c, { grant, request: view.id });
      return view;
    }),
  );

  app.put('/api/share/process/requests/:id/files', lanOnly, (c) =>
    answer(c, true, async (grant) => {
      const name = c.req.query('name') ?? '';
      const result = await service.receive(grant, c.req.param('id'), name, c.req.raw.body);
      if (result === 'too_large')
        throw new ProcessRefusal('The file is larger than announced.', 413);
      if (result === 'damaged') throw new ProcessRefusal('The file arrived damaged.', 400);
      return { ok: true };
    }),
  );

  app.post('/api/share/process/requests/:id/start', lanOnly, (c) =>
    answer(c, true, (grant) => service.start(grant, c.req.param('id'))),
  );

  app.get('/api/share/process/requests/:id', lanOnly, (c) =>
    answer(c, true, (grant) => service.status(grant, c.req.param('id'))),
  );

  app.delete('/api/share/process/requests/:id', lanOnly, (c) =>
    answer(c, true, (grant) => service.cancel(grant, c.req.param('id'))),
  );
}
