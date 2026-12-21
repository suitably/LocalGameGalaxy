import { Hono } from 'hono';
import fs from 'node:fs';
import path from 'node:path';
import { serverConfig } from '../../../config';
import { serveMedia } from '../../../utils/serveMedia';
import type { HonoEnv } from '../../../core/types';

export const tabletopMediaRouter = new Hono<HonoEnv>();

async function detectMimeFromFile(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  const EXT_MAP: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.gif': 'image/gif',
    '.json': 'application/json',
  };
  if (EXT_MAP[ext]) return EXT_MAP[ext];

  // Magic bytes fallback for extensionless files (e.g. Frontiers assets)
  let fd: fs.promises.FileHandle | null = null;
  try {
    fd = await fs.promises.open(filePath, 'r');
    const buf = Buffer.alloc(4);
    await fd.read(buf, 0, 4, 0);
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
    if (buf[0] === 0x3c) return 'image/svg+xml'; // < = SVG or XML
  } catch {
    // Ignore read errors
  } finally {
    if (fd) await fd.close();
  }

  return 'application/octet-stream';
}

// Token is enforced by requireAuth (see plugins/tabletop/index.ts)
tabletopMediaRouter.get('/tabletop/media', (c) =>
  serveMedia(c, {
    route: '/tabletop/media',
    roots: serverConfig.tabletopDirectories,
    mimeFor: detectMimeFromFile,
  }),
);
