import type { Context, Hono } from 'hono';
import type { HonoEnv } from '../../../core/types';
import { readJsonObject } from '../../../utils/body';
import { PullError } from '../pullClient';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { initialScan } from '../../../plugins/melodiq/services/scanner';
import { backlog } from '../auto/library';
import { processHosts } from './hostCapabilities';
import type { ProcessRunner } from './runner';

/**
 * The asking side, owner only (guarded by `registerSharePullRoutes`):
 * `GET /api/share/pull/process/hosts` (which remembered server can separate, and why not),
 * `GET /api/share/pull/process/songs` `{ songIds }` (the songs that can be sent: with a recording
 * and without stems), `GET /api/share/pull/process` (the requests), `POST /api/share/pull/process`
 * `{ songId, hostId }`, `DELETE /api/share/pull/process/:songId` (cancel).
 */
export function registerAskRoutes(
  app: Hono<HonoEnv>,
  runner: ProcessRunner,
  /** The owner cancelled this song's request. */
  onCancel: (songId: string) => void,
  /** The owner asked for this song to be separated. */
  onAsk: (songId: string) => void,
): void {
  const guarded = async (c: Context<HonoEnv>, work: () => Promise<object> | object) => {
    try {
      return c.json(await work());
    } catch (e: unknown) {
      if (e instanceof PullError) return c.json({ error: e.message }, 400);
      throw e;
    }
  };

  app.get('/api/share/pull/process/hosts', (c) =>
    guarded(c, async () => ({ hosts: await processHosts(runner.hosts) })),
  );

  app.get('/api/share/pull/process/songs', async (c) => {
    await initialScan();
    return c.json({ songIds: (await backlog([], [])).map((song) => song.id) });
  });

  app.get('/api/share/pull/process', (c) => c.json({ tasks: runner.list() }));

  app.post('/api/share/pull/process', async (c) => {
    const { songId, hostId } = await readJsonObject<{ songId: unknown; hostId: unknown }>(c);
    if (typeof songId !== 'string' || typeof hostId !== 'string') {
      return c.json({ error: 'songId and hostId are required' }, 400);
    }
    return guarded(c, async () => {
      const task = await runner.start(songId, hostId);
      onAsk(songId);
      return task;
    });
  });

  app.delete('/api/share/pull/process/:songId', (c) =>
    guarded(c, () => {
      const task = runner.cancel(c.req.param('songId'));
      onCancel(c.req.param('songId'));
      return task;
    }),
  );
}
