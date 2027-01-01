import type { Context, Hono } from 'hono';
import type { HonoEnv } from '../../../core/types';
import { readJsonObject } from '../../../utils/body';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { initialScan } from '../../../plugins/melodiq/services/scanner';
import type { AutoSeparation } from './service';

/** Most songs of a play queue that are looked at. */
const MAX_PLAY_QUEUE = 200;

/**
 * Automatic separation, owner only (guarded by `registerSharePullRoutes`):
 * `GET /api/share/pull/auto` (setting and queue), `PUT /api/share/pull/auto`
 * `{ enabled?, paused?, hostId? }`, `GET /api/share/pull/auto/backlog` `{ count }`,
 * `PUT /api/share/pull/auto/priority` `{ songIds }` (the play queue),
 * `DELETE /api/share/pull/auto/items/:songId`, `POST /api/share/pull/auto/items/:songId/retry`.
 */
export function registerAutoRoutes(app: Hono<HonoEnv>, auto: AutoSeparation): void {
  const answer = async (c: Context<HonoEnv>, work: () => Promise<object> | object) => {
    // the songs must be known before the queue is judged by them
    await initialScan();
    return c.json(await work());
  };

  app.get('/api/share/pull/auto', (c) => answer(c, () => auto.view()));

  app.get('/api/share/pull/auto/backlog', (c) =>
    answer(c, async () => ({ count: await auto.backlogCount() })),
  );

  app.put('/api/share/pull/auto', async (c) => {
    const body = await readJsonObject<{ enabled: unknown; paused: unknown; hostId: unknown }>(c);
    const change: Parameters<AutoSeparation['configure']>[0] = {};
    if (typeof body.enabled === 'boolean') change.enabled = body.enabled;
    if (typeof body.paused === 'boolean') change.paused = body.paused;
    if (typeof body.hostId === 'string' || body.hostId === null) {
      change.hostId = body.hostId || null;
    }
    return answer(c, () => auto.configure(change));
  });

  app.put('/api/share/pull/auto/priority', async (c) => {
    const { songIds } = await readJsonObject<{ songIds: unknown }>(c);
    if (!Array.isArray(songIds)) return c.json({ error: 'songIds is required' }, 400);
    const ids = songIds.filter((id): id is string => typeof id === 'string');
    return answer(c, () => {
      auto.prioritize(ids.slice(0, MAX_PLAY_QUEUE));
      return { ok: true };
    });
  });

  app.delete('/api/share/pull/auto/items/:songId', (c) =>
    answer(c, () => auto.remove(c.req.param('songId'))),
  );

  app.post('/api/share/pull/auto/items/:songId/retry', (c) =>
    answer(c, () => auto.retry(c.req.param('songId'))),
  );
}
