import type { Context, Hono } from 'hono';
import type { HonoEnv } from '../../../core/types';
import { requireScope, type HostLinkEnv } from '../../../core/hostLink/app';
import { audit } from '../../../core/audit';
import { readJsonObject } from '../../../utils/body';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { initialScan } from '../../../plugins/melodiq/services/scanner';
import { parseProcessRequest } from './requestBody';
import { ProcessRefusal, type ProcessService } from './service';
import type { ProcessCapability } from './types';

const NOT_ALLOWED =
  'This device may not ask for vocal separation here. Its owner can allow it under "My devices".';

/**
 * Separation for a paired host (ADR-0015 decision 4, scope `process`), on the TLS port only:
 * `GET /api/share/process` (may it, and can this host), `POST /api/share/process/requests`,
 * `PUT …/requests/:id/files?name=` (raw body), `POST …/requests/:id/start`,
 * `GET …/requests/:id`, `DELETE …/requests/:id` (cancel). The grant of the caller's fingerprint
 * names whose requests these are.
 */
export function registerProcessRoutes(app: Hono<HostLinkEnv>, service: ProcessService): void {
  const answer = async (
    c: Context<HostLinkEnv>,
    needsScope: boolean,
    work: (grant: string) => Promise<object> | object,
  ) => {
    c.header('Cache-Control', 'no-store');
    const { ref: grant, scopes } = c.get('peer');
    if (!grant) return c.json({ error: 'This device is not remembered here.' }, 403);
    if (needsScope && !scopes.includes('process')) return c.json({ error: NOT_ALLOWED }, 403);
    try {
      // the songs must be known before a request is judged by them
      await initialScan();
      return c.json(await work(grant));
    } catch (e: unknown) {
      if (e instanceof ProcessRefusal) return c.json({ error: e.message }, e.status);
      throw e;
    }
  };

  app.get('/api/share/process', requireScope('pull'), (c) =>
    answer(c, false, () => service.capability(c.get('peer').scopes.includes('process'))),
  );

  app.post('/api/share/process/requests', (c) =>
    answer(c, true, async (grant) => {
      const body = parseProcessRequest(await readJsonObject<Record<string, unknown>>(c));
      if (typeof body === 'string') throw new ProcessRefusal(body, 400);
      const view = await service.create(grant, body, () => c.get('stillAllowed')('process'));
      audit('share.process_requested', c as unknown as Context<HonoEnv>, {
        grant,
        request: view.id,
      });
      return view;
    }),
  );

  app.put('/api/share/process/requests/:id/files', (c) =>
    answer(c, true, async (grant) => {
      const name = c.req.query('name') ?? '';
      const result = await service.receive(grant, c.req.param('id'), name, c.req.raw.body, () =>
        c.get('stillAllowed')('process'),
      );
      if (result === 'too_large')
        throw new ProcessRefusal('The file is larger than announced.', 413);
      if (result === 'damaged') throw new ProcessRefusal('The file arrived damaged.', 400);
      return { ok: true };
    }),
  );

  app.post('/api/share/process/requests/:id/start', (c) =>
    answer(c, true, (grant) =>
      service.start(grant, c.req.param('id'), () => c.get('stillAllowed')('process')),
    ),
  );

  app.get('/api/share/process/requests/:id', (c) =>
    answer(c, true, (grant) => service.status(grant, c.req.param('id'))),
  );

  app.delete('/api/share/process/requests/:id', (c) =>
    answer(c, true, (grant) => service.cancel(grant, c.req.param('id'))),
  );
}

/**
 * Without the song library: only the answer that nothing can be separated here. An asking host
 * would take a missing route for an older server that needs an update.
 */
export function registerNoProcessRoute(app: Hono<HostLinkEnv>): void {
  const none: ProcessCapability = {
    available: false,
    reason: 'no_library',
    types: [],
    maxBytes: 0,
  };
  app.get('/api/share/process', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(none);
  });
}
