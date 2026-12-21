import { Hono } from 'hono';
import path from 'node:path';
import { resolveSecurePath } from '../../../utils/helpers';
import { streamFile } from '../../../utils/fileStream';
import type { HonoEnv } from '../../../core/types';

export const mediaRouter = new Hono<HonoEnv>();

const MIME_MAP: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
  '.mkv': 'video/x-matroska',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.mxl': 'application/vnd.recordare.musicxml',
  '.musicxml': 'application/vnd.recordare.musicxml+xml',
  '.xml': 'application/xml',
  '.mid': 'audio/midi',
  '.midi': 'audio/midi',
  '.gp': 'application/octet-stream',
};

mediaRouter.get('/media', async (c) => {
  const targetPath = c.req.query('path');
  if (!targetPath) {
    return c.text('Missing path', 400);
  }

  // Remote web URLs are not served through /media (embed or load directly in client)
  if (targetPath.startsWith('http://') || targetPath.startsWith('https://')) {
    return c.text('Remote URLs are not supported via /media', 400);
  }

  const safePath = resolveSecurePath(targetPath);
  if (!safePath) {
    return c.text('Access Denied or File Not Found', 403);
  }

  try {
    const mimeType = MIME_MAP[path.extname(safePath).toLowerCase()] || 'application/octet-stream';
    return await streamFile(c, safePath, mimeType, 'public, max-age=604800, immutable');
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.text(`File error: ${msg}`, 500);
  }
});
