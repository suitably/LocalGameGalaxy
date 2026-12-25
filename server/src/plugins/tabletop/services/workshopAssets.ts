import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { serverConfig } from '../../../config';
import { fetchPublicFile } from './publicImageFetch';

/**
 * Images of Workshop games stored on the companion (#702, maintainer decision 2026-11-15:
 * the companion keeps imported Workshop games for everyone who uses it, like Melodiq songs).
 *
 * One shared store keyed by image URL in `<tabletop save root>/.assets/` (the scanner skips dot
 * folders): `<sha256(url)>` holds the bytes, `<sha256(url)>.json` the URL and content type.
 * Game JSON keeps the original URLs; clients ask `/tabletop/stored-asset?url=` first.
 */
const ASSETS_FOLDER = '.assets';
const MAX_STORED_ASSET_BYTES = 25 * 1024 * 1024;
const CONCURRENCY = 4;

const assetsRoot = (): string => path.join(serverConfig.tabletopSaveRoot, ASSETS_FOLDER);
const keyOf = (url: string): string => crypto.createHash('sha256').update(url).digest('hex');

export interface StoredAssetMeta {
  url: string;
  contentType: string;
  bytes: number;
  storedAt: number;
}

export interface AssetJobStatus {
  total: number;
  stored: number;
  failed: number;
  running: boolean;
}

/** Asset download progress per stored game id (in memory, like Melodiq's download jobs). */
export const ASSET_JOBS = new Map<string, AssetJobStatus>();

const isRemote = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//i.test(v);

/**
 * Remote image URLs a game renders: `image`, `previewImage`, `spriteSheet.url`, image values and
 * the table background (same fields as the app's `collectGameImageUrls`).
 */
function collectImageUrls(game: unknown): string[] {
  const urls = new Set<string>();
  const add = (v: unknown) => {
    if (isRemote(v)) urls.add(v);
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;
    const rec = value as Record<string, unknown>;
    add(rec.image);
    add(rec.previewImage);
    add(rec.backgroundImageUrl);
    if (rec.type === 'image') add(rec.value);
    if (rec.spriteSheet && typeof rec.spriteSheet === 'object') {
      add((rec.spriteSheet as Record<string, unknown>).url);
    }
    for (const child of Object.values(rec)) if (child && typeof child === 'object') visit(child);
  };
  const g = game as Record<string, unknown> | null;
  visit(g?.widgets);
  visit(g?.table);
  return [...urls];
}

/** Whether the bytes start like a JPEG, PNG, GIF, BMP or WebP file. */
function looksLikeImage(bytes: Buffer): boolean {
  const start = bytes.toString('latin1', 0, 12);
  return (
    start.startsWith('\xff\xd8\xff') ||
    start.startsWith('\x89PNG') ||
    start.startsWith('GIF8') ||
    start.startsWith('BM') ||
    /^RIFF[^]{4}WEBP/.test(start)
  );
}

/** An image by its type, or by its first bytes when the host names no useful type. */
const isImage = (contentType: string, bytes: Buffer): boolean => {
  const type = contentType.split(';')[0].trim().toLowerCase();
  if (type === '' || type === 'application/octet-stream') return looksLikeImage(bytes);
  return type.startsWith('image/');
};

/** The download, replaceable in tests. */
export const imageSource = { fetch: fetchPublicFile };

export async function readStoredAsset(
  url: string,
): Promise<{ filePath: string; meta: StoredAssetMeta } | null> {
  const base = path.join(assetsRoot(), keyOf(url));
  try {
    const meta = JSON.parse(await fs.promises.readFile(`${base}.json`, 'utf-8')) as StoredAssetMeta;
    if (meta.url !== url || !fs.existsSync(base)) return null;
    return { filePath: base, meta };
  } catch {
    return null;
  }
}

/** Downloads one image into the store; true when it is stored (now or before). */
async function storeAsset(url: string): Promise<boolean> {
  if (await readStoredAsset(url)) return true;
  try {
    const file = await imageSource.fetch(url, MAX_STORED_ASSET_BYTES);
    if (!file || file.bytes.length === 0 || !isImage(file.contentType, file.bytes)) return false;
    const { contentType, bytes } = file;
    const base = path.join(assetsRoot(), keyOf(url));
    await fs.promises.mkdir(assetsRoot(), { recursive: true });
    await fs.promises.writeFile(base, bytes);
    const meta: StoredAssetMeta = {
      url,
      contentType: contentType || 'application/octet-stream',
      bytes: bytes.length,
      storedAt: Date.now(),
    };
    await fs.promises.writeFile(`${base}.json`, JSON.stringify(meta), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

/** Stores every image of a game; progress is readable in `ASSET_JOBS` under `gameId`. */
export async function storeGameAssets(gameId: string, game: unknown): Promise<AssetJobStatus> {
  const queue = collectImageUrls(game);
  const status: AssetJobStatus = { total: queue.length, stored: 0, failed: 0, running: true };
  ASSET_JOBS.set(gameId, status);
  const worker = async () => {
    for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
      if (await storeAsset(url)) status.stored += 1;
      else status.failed += 1;
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  status.running = false;
  return status;
}
