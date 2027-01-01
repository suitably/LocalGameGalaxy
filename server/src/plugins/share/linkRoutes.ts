import type { Hono } from 'hono';
import { requireScope, type HostLinkEnv } from '../../core/hostLink/app';
import { shareKind } from './kinds';
import { registerNoProcessRoute, registerProcessRoutes } from './process/routes';
import { processService, type ProcessService } from './process/service';
import { registerReadRoutes } from './readRoutes';

/**
 * What a paired host may do on the TLS port, known by its fingerprint: read the library and
 * stream from it (scope `pull`), and ask for vocal separation (scope `process`). The caller's
 * address plays no part here (`core/lan.ts` belongs to the plain port). Called after the plugins are
 * loaded: without the song library there is nothing to separate.
 */
export function registerShareLinkRoutes(
  app: Hono<HostLinkEnv>,
  processing: ProcessService = processService,
): void {
  app.use('/api/share/*', requireScope('pull'));
  // cheap, so that a device can notice that this host is gone or no longer lets it read
  app.get('/api/share/ping', (c) => c.json({ ok: true }));
  registerReadRoutes(app, [], () => null);
  if (shareKind('song')) registerProcessRoutes(app, processing);
  else registerNoProcessRoute(app);
}
