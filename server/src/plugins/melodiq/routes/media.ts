import { Hono } from 'hono';
import path from 'node:path';
import { serveMedia } from '../../../utils/serveMedia';
import type { HonoEnv } from '../../../core/types';
import { mediaKeys } from '../services/mediaKeys';

export const mediaRouter = new Hono<HonoEnv>();

export const MIME_MAP: Record<string, string> = {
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

mediaRouter.get('/media', (c) =>
  serveMedia(c, {
    route: '/media',
    mimeFor: (p) => MIME_MAP[path.extname(p).toLowerCase()] || 'application/octet-stream',
  }),
);

/** A short-lived key that opens `/media` and nothing else (#2159); any valid token may ask for one. */
mediaRouter.post('/api/media-key', (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json(mediaKeys.issue(c.get('apiKey')?.id ?? null));
});
