import crypto from 'node:crypto';
import { withKeyLock } from '../../utils/keyedLock';
import { hashFile } from './hash';
import { versionKey } from './itemFiles';
import {
  shareKind,
  shareKinds,
  type LocalFile,
  type LocalItem,
  type ShareFile,
  type ShareItem,
  type ShareItemKind,
} from './kinds';

export interface ShareFileWithHash extends ShareFile {
  /** SHA-256 of the file content, hex. */
  sha256: string;
}

export interface ShareItemDetail extends Omit<ShareItem, 'files' | 'lyrics'> {
  /** SHA-256 over the sorted `name`/`sha256` pairs: equal when two copies have the same content. */
  hash: string;
  files: ShareFileWithHash[];
}

const sizeOf = (files: LocalFile[]): number => files.reduce((sum, f) => sum + f.size, 0);

/**
 * Every shareable item with its file count and size, of the kinds whose plugin is loaded; items
 * without readable files are left out.
 */
export async function buildManifest(): Promise<ShareItem[]> {
  const items: ShareItem[] = [];
  const add = async ({ item, files, details }: LocalItem) => {
    try {
      const list = await files();
      if (list.length === 0) return;
      items.push({ ...item, files: list.length, bytes: sizeOf(list), ...details?.(list) });
    } catch {
      // a folder that vanished since the last scan is not offered
    }
  };
  for (const kind of shareKinds()) {
    await kind.ready?.();
    for (const item of kind.list()) await add(item);
  }
  return items;
}

/** Hashes by path, size and modification time, so an unchanged file is read once per process. */
const hashCache = new Map<string, string>();
const MAX_CACHED_HASHES = 50_000;

async function sha256Of(file: LocalFile): Promise<string> {
  if (file.content) return crypto.createHash('sha256').update(file.content).digest('hex');
  const key = versionKey(file);
  const cached = hashCache.get(key);
  if (cached) return cached;
  const digest = await hashFile(file.path);
  if (hashCache.size >= MAX_CACHED_HASHES) hashCache.clear();
  hashCache.set(key, digest);
  return digest;
}

/** The content hash of an item from its files' names and hashes (order-independent). */
function itemHash(files: Pick<ShareFileWithHash, 'name' | 'sha256'>[]): string {
  const hash = crypto.createHash('sha256');
  for (const f of [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    hash.update(`${f.name}\0${f.sha256}\n`);
  }
  return hash.digest('hex');
}

/** One item with a hash per file; null when it does not exist or is not shareable. */
export async function describeItem(
  kind: ShareItemKind,
  id: string,
): Promise<ShareItemDetail | null> {
  const local = shareKind(kind)?.find(id);
  const listed = (await local?.files()) ?? [];
  if (!local || listed.length === 0) return null;
  // one item at a time: several large files hashed in parallel would stall the disk
  return withKeyLock('share-hash', async () => {
    const files: ShareFileWithHash[] = [];
    for (const f of listed) {
      files.push({ name: f.name, size: f.size, mtimeMs: f.mtimeMs, sha256: await sha256Of(f) });
    }
    return { ...local.item, bytes: sizeOf(listed), hash: itemHash(files), files };
  });
}

/** A file the manifest lists for this item; null for any other name. */
export async function resolveItemFile(
  kind: ShareItemKind,
  id: string,
  name: string,
): Promise<Pick<LocalFile, 'path' | 'content'> | null> {
  const files = await shareKind(kind)?.find(id)?.files();
  return files?.find((f) => f.name === name) ?? null;
}
