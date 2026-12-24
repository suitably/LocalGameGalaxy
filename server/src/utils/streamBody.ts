import { Readable } from 'node:stream';
import type { Context } from 'hono';

/**
 * The response body for a Node stream. Never cast a Node stream to `ReadableStream` instead:
 * `Response` then wraps it as an async iterable, and that wrapper closes itself once more after the
 * client has gone, in a microtask nobody can catch, which ends the whole server process (#1272).
 *
 * `open` is not called for a HEAD request: nobody reads that body, so its file would stay open.
 */
export function streamBody(c: Context, open: () => Readable): ReadableStream | null {
  if (c.req.method === 'HEAD') return null;
  return Readable.toWeb(open()) as unknown as ReadableStream;
}
