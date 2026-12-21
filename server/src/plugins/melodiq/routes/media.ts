import { Hono } from 'hono';
import path from 'node:path';
import { serveMedia } from '../../../utils/serveMedia';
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

mediaRouter.get('/media', (c) =>
  serveMedia(c, {
    route: '/media',
    mimeFor: (p) => MIME_MAP[path.extname(p).toLowerCase()] || 'application/octet-stream',
  }),
);
