import type { Context, Env, Hono, MiddlewareHandler } from 'hono';
import { streamFile } from '../../utils/fileStream';
import { isShareItemKind } from './kinds';
import { buildManifest, describeItem, resolveItemFile } from './manifest';

/**
 * Reading the shared library: `GET /api/share/manifest`, `GET /api/share/items/:kind/:id` (files
 * with hashes) and `GET /api/share/items/:kind/:id/file?name=` (ranged). Served to a one-time
 * share on the plain port and to a paired host on the TLS port; `guard` decides who may.
 */
export function registerReadRoutes<E extends Env>(
  app: Hono<E>,
  guard: MiddlewareHandler<E>[],
  /** When a one-time share ends; null for a paired host. */
  expiresAt: () => number | null,
): void {
  const guarded: MiddlewareHandler<E> = async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  };
  for (const path of ['/api/share/manifest', '/api/share/items/*']) {
    app.use(path, guarded, ...guard);
  }

  app.get('/api/share/manifest', async (c) =>
    c.json({ expiresAt: expiresAt(), items: await buildManifest() }),
  );

  app.get('/api/share/items/:kind/:id', async (c) => {
    const kind = c.req.param('kind') ?? '';
    const id = c.req.param('id') ?? '';
    const detail = isShareItemKind(kind) ? await describeItem(kind, id) : null;
    return detail ? c.json(detail) : c.json({ error: 'Item not found' }, 404);
  });

  app.get('/api/share/items/:kind/:id/file', async (c) => {
    const kind = c.req.param('kind') ?? '';
    const name = c.req.query('name');
    if (!isShareItemKind(kind) || !name) return c.json({ error: 'Item not found' }, 404);
    // the name must be one the manifest lists; it is never used as a path
    const file = await resolveItemFile(kind, c.req.param('id') ?? '', name);
    if (!file) return c.json({ error: 'File not found' }, 404);
    if (file.content) {
      // the whole text, also for a range: the other server then replaces its partial file
      return c.body(new Uint8Array(file.content), 200, {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
    }
    try {
      return await streamFile(
        c as unknown as Context,
        file.path,
        'application/octet-stream',
        'no-store',
      );
    } catch {
      return c.json({ error: 'File not found' }, 404);
    }
  });
}
