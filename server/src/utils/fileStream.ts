import fs from 'node:fs';
import type { Context } from 'hono';
import { streamBody } from './streamBody';

/**
 * Parses a single `bytes=` range against a file size: `start-end` (end clamped to the last
 * byte), `start-` and the suffix form `-length`. Returns `null` for a header it does not
 * understand (multi-range, other units; the full file is sent, as RFC 9110 allows) and
 * `'unsatisfiable'` for a range outside the file.
 */
function parseRange(
  header: string,
  fileSize: number,
): { start: number; end: number } | 'unsatisfiable' | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;
  if (!rawStart) {
    const length = parseInt(rawEnd, 10);
    if (length <= 0 || fileSize === 0) return 'unsatisfiable';
    return { start: Math.max(0, fileSize - length), end: fileSize - 1 };
  }
  const start = parseInt(rawStart, 10);
  const end = rawEnd ? Math.min(parseInt(rawEnd, 10), fileSize - 1) : fileSize - 1;
  if (start >= fileSize || start > end) return 'unsatisfiable';
  return { start, end };
}

/**
 * SVG and other XML types can carry scripts that would run on this origin when opened directly:
 * sandbox them. As an image (`<img>`, CSS) they keep working.
 */
export function scriptGuard(mimeType: string): Record<string, string> {
  if (!/[/+]xml\b/i.test(mimeType)) return {};
  return {
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    'X-Content-Type-Options': 'nosniff',
  };
}

/**
 * Streams a file with HTTP range support (audio seeking). The caller has already checked
 * that `filePath` is allowed; this only reads it.
 */
export async function streamFile(
  c: Context,
  filePath: string,
  mimeType: string,
  cacheControl = 'no-cache',
): Promise<Response> {
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) return c.text('Not a file', 400);
  const fileSize = stat.size;
  const range = c.req.header('range');

  const parsed = range ? parseRange(range, fileSize) : null;
  if (parsed === 'unsatisfiable') {
    return c.body(null, 416, { 'Content-Range': `bytes */${fileSize}` });
  }
  if (parsed) {
    const { start, end } = parsed;
    const body = streamBody(c, () => fs.createReadStream(filePath, { start, end }));
    return c.newResponse(body, 206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Type': mimeType,
      ...scriptGuard(mimeType),
      'Cache-Control': cacheControl,
    });
  }

  const body = streamBody(c, () => fs.createReadStream(filePath));
  return c.newResponse(body, 200, {
    'Accept-Ranges': 'bytes',
    'Content-Length': String(fileSize),
    'Content-Type': mimeType,
    ...scriptGuard(mimeType),
    'Cache-Control': cacheControl,
  });
}
