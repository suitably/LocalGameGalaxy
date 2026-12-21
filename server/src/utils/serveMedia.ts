import type { Context } from 'hono';
import { resolveSecurePath } from './helpers';
import { streamFile } from './fileStream';

export interface ServeMediaOptions {
  /** Route label used in the "remote URLs" message, e.g. `/media`. */
  route: string;
  /** Allowed root directories (defaults to resolveSecurePath's own default). */
  roots?: string[];
  mimeFor: (safePath: string) => string | Promise<string>;
}

/** Shared `?path=` media endpoint: validates the path, resolves it securely and streams the file. */
export async function serveMedia(c: Context, opts: ServeMediaOptions): Promise<Response> {
  const targetPath = c.req.query('path');
  if (!targetPath) return c.text('Missing path', 400);

  if (targetPath.startsWith('http://') || targetPath.startsWith('https://')) {
    return c.text(`Remote URLs are not supported via ${opts.route}`, 400);
  }

  const safePath = resolveSecurePath(targetPath, opts.roots);
  if (!safePath) return c.text('Access Denied or File Not Found', 403);

  try {
    const mimeType = await opts.mimeFor(safePath);
    return await streamFile(c, safePath, mimeType, 'public, max-age=604800, immutable');
  } catch (e: unknown) {
    console.error('[media] File error:', e);
    return c.text('File error', 500);
  }
}
