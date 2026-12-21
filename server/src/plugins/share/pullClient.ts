import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ShareFileWithHash, ShareItem, ShareItemDetail, ShareItemKind } from './manifest';
import { hashFile } from './hash';
import { isLanAddress } from './lan';
import { parseItemDetail, parseManifest, partPath } from './pullPlan';

export interface RemoteShare {
  /** Origin of the sharing server, e.g. `http://192.168.1.20:3000`. */
  url: string;
  token: string;
  expiresAt: number;
}

/** An error whose message may be shown to the owner as it is. */
export class PullError extends Error {}

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * The origin of a sharing server from what the owner typed; the host must be on the local
 * network (an address, or a name that resolves only to local addresses).
 */
export async function resolveShareUrl(input: string): Promise<string> {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `http://${input.trim()}`);
  } catch {
    throw new PullError('That is not a server address.');
  }
  if (url.username || url.password) throw new PullError('That is not a server address.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  let addresses: string[];
  try {
    addresses = (await dns.promises.lookup(host, { all: true })).map((a) => a.address);
  } catch {
    throw new PullError('The server address could not be found.');
  }
  if (addresses.length === 0 || !addresses.every(isLanAddress)) {
    throw new PullError('Library sharing works only with a server on the local network.');
  }
  return url.origin;
}

async function request(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (e: unknown) {
    if (signal?.aborted) throw e;
    throw new PullError('The other server did not answer.');
  }
}

const failure = async (res: Response): Promise<PullError> => {
  if (res.status === 401) return new PullError('The share has ended or the code was wrong.');
  if (res.status === 429) return new PullError('Too many attempts. Try again in a minute.');
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  const detail = typeof body?.error === 'string' ? `: ${body.error.slice(0, 200)}` : '';
  return new PullError(`The other server answered ${res.status}${detail}`);
};

const auth = (share: RemoteShare) => ({ Authorization: `Bearer ${share.token}` });

export async function redeemShare(url: string, code: string, name: string): Promise<RemoteShare> {
  const res = await request(`${url}/api/share/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, name }),
  });
  if (!res.ok) throw await failure(res);
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body?.token !== 'string' || typeof body.expiresAt !== 'number') {
    throw new PullError('The other server sent an unreadable answer.');
  }
  return { url, token: body.token, expiresAt: body.expiresAt };
}

export async function fetchManifest(share: RemoteShare): Promise<ShareItem[]> {
  const res = await request(`${share.url}/api/share/manifest`, { headers: auth(share) });
  if (!res.ok) throw await failure(res);
  return parseManifest(await res.json().catch(() => null));
}

const itemUrl = (share: RemoteShare, kind: ShareItemKind, id: string): string =>
  `${share.url}/api/share/items/${kind}/${encodeURIComponent(id)}`;

export async function fetchItem(
  share: RemoteShare,
  kind: ShareItemKind,
  id: string,
  signal?: AbortSignal,
): Promise<ShareItemDetail> {
  // hashing a large item on the other side takes longer than a normal request
  const res = await fetch(itemUrl(share, kind, id), { headers: auth(share), signal }).catch(
    (e: unknown) => {
      if (signal?.aborted) throw e;
      throw new PullError('The other server did not answer.');
    },
  );
  if (!res.ok) throw await failure(res);
  const detail = parseItemDetail(await res.json().catch(() => null));
  if (typeof detail === 'string') throw new PullError(detail);
  return detail;
}

const sizeOf = async (file: string): Promise<number | null> => {
  try {
    const stat = await fs.promises.lstat(file);
    return stat.isFile() ? stat.size : -1;
  } catch {
    return null;
  }
};

const matches = async (file: string, expected: ShareFileWithHash): Promise<boolean> =>
  (await sizeOf(file)) === expected.size && (await hashFile(file)) === expected.sha256;

export type FileOutcome = 'downloaded' | 'present';

export interface DownloadOptions {
  signal?: AbortSignal;
  /** Called with the number of bytes now on disk for this file (also for resumed bytes). */
  onProgress?: (bytes: number) => void;
}

/**
 * Brings one file of an item to `target`. A file that is already there with the same content
 * is kept (`present`); one with other content is never overwritten. The download goes to a
 * hidden `.part` file, continues an earlier partial file with a `Range` request, and is renamed
 * only when size and SHA-256 match; after a mismatch it starts once more from zero.
 */
export async function downloadFile(
  share: RemoteShare,
  item: Pick<ShareItemDetail, 'kind' | 'id'>,
  file: ShareFileWithHash,
  target: string,
  { signal, onProgress }: DownloadOptions = {},
): Promise<FileOutcome> {
  const existing = await sizeOf(target);
  if (existing !== null) {
    if (await matches(target, file)) {
      onProgress?.(file.size);
      return 'present';
    }
    throw new PullError(`"${file.name}" already exists here with other content.`);
  }
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const part = partPath(target);
  const url = `${itemUrl(share, item.kind, item.id)}/file?name=${encodeURIComponent(file.name)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    let offset = attempt === 0 ? ((await sizeOf(part)) ?? 0) : 0;
    if (offset < 0 || offset > file.size) offset = 0;
    if (offset === 0) await fs.promises.rm(part, { force: true });
    if (offset < file.size || file.size === 0) {
      const headers = { ...auth(share), ...(offset > 0 ? { Range: `bytes=${offset}-` } : {}) };
      const res = await fetch(url, { headers, signal, redirect: 'error' }).catch((e: unknown) => {
        if (signal?.aborted) throw e;
        throw new PullError('The other server did not answer.');
      });
      if (!res.ok || !res.body) throw await failure(res);
      // 200 instead of 206: the server sent the whole file, so the partial file is replaced
      const append = offset > 0 && res.status === 206;
      let written = append ? offset : 0;
      const body = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
      body.on('data', (chunk: Buffer) => {
        written += chunk.length;
        onProgress?.(Math.min(written, file.size));
      });
      await pipeline(body, fs.createWriteStream(part, { flags: append ? 'a' : 'w' }));
    }
    if (await matches(part, file)) {
      await fs.promises.rename(part, target);
      onProgress?.(file.size);
      return 'downloaded';
    }
    await fs.promises.rm(part, { force: true });
  }
  throw new PullError(`"${file.name}" arrived damaged (size or hash differs).`);
}
