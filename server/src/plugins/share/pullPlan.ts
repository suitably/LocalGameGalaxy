import path from 'node:path';
import sanitize from 'sanitize-filename';
import { sanitizeFilename } from '../../utils/helpers';
import type { ShareFileWithHash, ShareItem, ShareItemDetail, ShareItemKind } from './manifest';

/** Limits for what a sharing server may announce; it is another machine, so nothing is trusted. */
const MAX_FILES_PER_ITEM = 5000;
const MAX_NAME_LENGTH = 400;
const SHA256 = /^[0-9a-f]{64}$/;

/**
 * True for a relative file name that stays inside its item folder on every platform: forward
 * slashes, every segment a plain file name (no `..`, no reserved characters), nothing hidden.
 */
function isSafeRelativeName(name: unknown): name is string {
  if (typeof name !== 'string' || !name || name.length > MAX_NAME_LENGTH) return false;
  return name
    .split('/')
    .every((seg) => seg !== '' && !seg.startsWith('.') && sanitize(seg) === seg);
}

/** Folder name for the copy: the sharing server's folder name, else built from creator and title. */
export function targetFolderName(item: Pick<ShareItem, 'folder' | 'title' | 'creator'>): string {
  const clean = (value: string) => sanitizeFilename(value).replace(/^\.+/, '').slice(0, 120);
  const fromFolder = clean(item.folder ?? '');
  if (fromFolder) return fromFolder;
  const built = clean([item.creator, item.title].filter(Boolean).join(' - '));
  return built || 'Shared item';
}

const isKind = (v: unknown): v is ShareItemKind => v === 'song' || v === 'tabletop';
const isSize = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 300) : '');

/** Reads a manifest answer; entries that are not well-formed items are dropped. */
export function parseManifest(body: unknown): ShareItem[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const result: ShareItem[] = [];
  for (const raw of items as Record<string, unknown>[]) {
    if (!raw || !isKind(raw.kind) || typeof raw.id !== 'string' || !raw.id) continue;
    if (!isSize(raw.files) || !isSize(raw.bytes)) continue;
    result.push({
      kind: raw.kind,
      id: raw.id.slice(0, 128),
      title: text(raw.title) || raw.id.slice(0, 128),
      creator: text(raw.creator) || null,
      folder: text(raw.folder),
      files: raw.files,
      bytes: raw.bytes,
      ...(raw.stems === true ? { stems: true as const } : {}),
    });
  }
  return result;
}

/**
 * Reads an item answer; returns an error text when a file name is unsafe, a hash is malformed,
 * a name repeats or the list is too long. Nothing of such an item is downloaded.
 */
export function parseItemDetail(body: unknown): ShareItemDetail | string {
  const raw = body as Record<string, unknown> | null;
  const [summary] = parseManifest({ items: [{ ...raw, files: 0 }] });
  if (!raw || !summary) return 'The other server sent an unreadable item.';
  if (!Array.isArray(raw.files) || raw.files.length === 0) return 'The item has no files.';
  if (raw.files.length > MAX_FILES_PER_ITEM) return 'The item has too many files.';
  const files: ShareFileWithHash[] = [];
  const seen = new Set<string>();
  for (const f of raw.files as Record<string, unknown>[]) {
    if (!f || !isSafeRelativeName(f.name)) return 'The item has a file name that is not allowed.';
    // case-insensitive file systems would write two such names to one file
    const key = f.name.toLowerCase();
    if (seen.has(key)) return 'The item lists a file name twice.';
    seen.add(key);
    if (!isSize(f.size) || typeof f.sha256 !== 'string' || !SHA256.test(f.sha256)) {
      return 'The item has a file without a valid size or hash.';
    }
    files.push({ name: f.name, size: f.size, mtimeMs: Number(f.mtimeMs) || 0, sha256: f.sha256 });
  }
  return { ...summary, hash: text(raw.hash), files };
}

/** Absolute path of one item file below the item's target folder. */
export const targetPath = (folder: string, name: string): string =>
  path.join(folder, ...name.split('/'));

/** Hidden partial file next to the target; the scanners and the share skip dot files. */
export const partPath = (target: string): string =>
  path.join(path.dirname(target), `.${path.basename(target)}.part`);
