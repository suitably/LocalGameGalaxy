import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ShareItem, ShareItemKind } from './kinds';
import type { ShareFileWithHash, ShareItemDetail } from './manifest';
import { hashFile } from './hash';
import { isLanAddress } from '../../core/lan';
import { parseItemDetail, parseManifest, partPath } from './pullPlan';
import type { LinkOffer } from './pairing';
import { FINGERPRINT } from '../../core/hostLink/trustStore';
import { NOT_PAIRED } from '../../core/hostLink/app';
import type { LinkRequest } from '../../core/hostLink/client';
import { readCappedJson } from '../../utils/cappedBody';

/** A connection to the library of another server: by one-time code, or to a paired host. */
export interface RemoteShare {
  /** Origin of the sharing server, e.g. `http://192.168.1.20:3000`. */
  url: string;
  expiresAt: number;
  /** The paired host it leads to; a one-time share has none. */
  hostId?: string;
  /** A request to one of its share routes, with what proves this server's right. */
  fetch(path: string, init?: LinkRequest): Promise<Response>;
}

/** What the other server gives when its owner remembers this one. */
interface ReceivedGrant {
  serverId: string;
  name: string;
  scopes: string[];
  /** The other host's fingerprint and TLS port. */
  link: LinkOffer;
}

/** What the app tells apart without reading the message; a new one may be added, none renamed. */
export type PullErrorCode = 'other_unreachable' | 'share_refused';

/** An error whose message may be shown to the owner as it is. */
export class PullError extends Error {
  constructor(
    message: string,
    readonly code?: PullErrorCode,
  ) {
    super(message);
  }
}

/** The other server no longer accepts this one (revoked, or forgotten there). */
export class ForgottenError extends PullError {}

/** The pairing for the encrypted connection is missing or not confirmed yet. */
export class NotPairedError extends ForgottenError {}

/** The other server cannot be reached right now; what was asked may work later. */
export class UnreachableError extends PullError {
  constructor(message: string) {
    super(message, 'other_unreachable');
  }
}

const REQUEST_TIMEOUT_MS = 15_000;
/** A whole library's list, and one item with all its files. */
const MAX_MANIFEST_BYTES = 64 * 1024 * 1024;
const MAX_ITEM_BYTES = 8 * 1024 * 1024;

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
    throw new PullError('The server address could not be found.', 'other_unreachable');
  }
  if (addresses.length === 0 || !addresses.every(isLanAddress)) {
    throw new PullError(
      'Library sharing works only with a server on the local network.',
      'other_unreachable',
    );
  }
  return url.origin;
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new UnreachableError('The other server did not answer.');
  }
}

export const failure = async (res: Response): Promise<PullError> => {
  if (res.status === 401) {
    return new PullError('The share has ended or the code was wrong.', 'share_refused');
  }
  if (res.status === 429) return new PullError('Too many attempts. Try again in a minute.');
  const body = (await readCappedJson(res)) as { error?: unknown; code?: unknown } | null;
  if (res.status === 403 && body?.code === NOT_PAIRED) {
    return new ForgottenError('The other device no longer remembers this one.');
  }
  const detail = typeof body?.error === 'string' ? `: ${body.error.slice(0, 200)}` : '';
  return new PullError(`The other server answered ${res.status}${detail}`);
};

const parseLink = (raw: unknown): LinkOffer | undefined => {
  const { fingerprint, nonce, port } = (raw ?? {}) as Record<string, unknown>;
  return typeof port === 'number' &&
    Number.isInteger(port) &&
    port > 0 &&
    port < 65536 &&
    typeof fingerprint === 'string' &&
    FINGERPRINT.test(fingerprint) &&
    typeof nonce === 'string' &&
    /^[0-9a-f]{32}$/.test(nonce)
    ? { fingerprint, nonce, port }
    : undefined;
};

const parseGrant = (raw: unknown): ReceivedGrant | undefined => {
  const g = raw as Record<string, unknown> | undefined;
  const { serverId, name, scopes } = g ?? {};
  const link = parseLink(g?.link);
  if (typeof serverId !== 'string' || !serverId || !link) return undefined;
  return {
    serverId,
    name: typeof name === 'string' ? name.slice(0, 60) : '',
    scopes: Array.isArray(scopes) ? scopes.filter((s): s is string => typeof s === 'string') : [],
    link,
  };
};

/** The connection a one-time code opens: its token works on the plain port until it ends. */
const tokenShare = (url: string, token: string, expiresAt: number): RemoteShare => ({
  url,
  expiresAt,
  fetch: (path, init = {}) =>
    fetch(`${url}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
      redirect: 'error',
      ...(init.body && typeof init.body !== 'string' ? { duplex: 'half' } : {}),
    } as RequestInit),
});

const shareAnswer = async (url: string, res: Response) => {
  const body = (await readCappedJson(res)) as Record<string, unknown> | null;
  if (typeof body?.token !== 'string' || typeof body.expiresAt !== 'number') {
    throw new PullError('The other server sent an unreadable answer.');
  }
  return {
    share: tokenShare(url, body.token, body.expiresAt),
    grant: parseGrant(body.grant),
  };
};

const postJson = (url: string, value: unknown) =>
  request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });

/**
 * `deviceId` says that this server can keep a grant, should the other owner give one;
 * `fingerprint` that it can be paired for the encrypted connection.
 */
export async function redeemShare(
  url: string,
  code: string,
  name: string,
  deviceId?: string,
  fingerprint?: string,
) {
  const res = await postJson(`${url}/api/share/redeem`, { code, name, deviceId, fingerprint });
  if (!res.ok) throw await failure(res);
  return shareAnswer(url, res);
}

export async function fetchManifest(share: RemoteShare): Promise<ShareItem[]> {
  const res = await share
    .fetch('/api/share/manifest', { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    .catch(() => {
      throw new UnreachableError('The other server did not answer.');
    });
  if (!res.ok) throw await failure(res);
  return parseManifest(await readCappedJson(res, MAX_MANIFEST_BYTES));
}

export const itemPath = (kind: ShareItemKind, id: string): string =>
  `/api/share/items/${kind}/${encodeURIComponent(id)}`;

export async function fetchItem(
  share: RemoteShare,
  kind: ShareItemKind,
  id: string,
  signal?: AbortSignal,
): Promise<ShareItemDetail> {
  // hashing a large item on the other side takes longer than a normal request
  const res = await share.fetch(itemPath(kind, id), { signal }).catch((e: unknown) => {
    if (signal?.aborted) throw e;
    throw new UnreachableError('The other server did not answer.');
  });
  if (!res.ok) throw await failure(res);
  const detail = parseItemDetail(await readCappedJson(res, MAX_ITEM_BYTES));
  if (typeof detail === 'string') throw new PullError(detail);
  return detail;
}

/** Size of a regular file, -1 for anything else at that path, null when there is nothing. */
export const sizeOf = async (file: string): Promise<number | null> => {
  try {
    const stat = await fs.promises.lstat(file);
    return stat.isFile() ? stat.size : -1;
  } catch {
    return null;
  }
};

const matches = async (
  file: string,
  expected: ShareFileWithHash,
  signal?: AbortSignal,
): Promise<boolean> =>
  (await sizeOf(file)) === expected.size && (await hashFile(file, signal)) === expected.sha256;

/** The largest file that is copied: a long video in high quality stays well below it. */
const MAX_FILE_BYTES = 8 * 1024 * 1024 * 1024;
/** Both stems of one song; real ones are some ten MiB. */
export const MAX_STEMS_BYTES = 1024 * 1024 * 1024;
/** What stays free on the disk after a copy. */
const SPARE_BYTES = 200 * 1024 * 1024;

/** Free bytes of the disk of `dir`; unknown counts as enough. */
const freeSpace = async (dir: string): Promise<number> => {
  try {
    const { bavail, bsize } = await fs.promises.statfs(dir);
    return bavail * bsize;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
};

export interface DownloadOptions {
  signal?: AbortSignal;
  /** Called with the number of bytes now on disk for this file (also for resumed bytes). */
  onProgress?: (bytes: number) => void;
  /** Free bytes where the file goes; for tests. */
  freeBytes?: (dir: string) => Promise<number>;
}

/**
 * Downloads one file of an item into the hidden `.part` file next to `target` and returns its
 * path; `target` itself is not touched. An earlier partial file is continued with a `Range`
 * request. The file counts only when size and SHA-256 match; after a mismatch it starts once
 * more from zero.
 */
export async function stageFile(
  share: RemoteShare,
  item: Pick<ShareItemDetail, 'kind' | 'id'>,
  file: ShareFileWithHash,
  target: string,
  { signal, onProgress, freeBytes = freeSpace }: DownloadOptions = {},
): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new PullError(`"${file.name}" is too large to copy.`);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const part = partPath(target);
  const route = `${itemPath(item.kind, item.id)}/file?name=${encodeURIComponent(file.name)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    let offset = attempt === 0 ? ((await sizeOf(part)) ?? 0) : 0;
    if (offset < 0 || offset > file.size) offset = 0;
    if (offset === 0) await fs.promises.rm(part, { force: true });
    if (offset < file.size || file.size === 0) {
      if (file.size - offset + SPARE_BYTES > (await freeBytes(path.dirname(target)))) {
        throw new PullError(`Not enough free space on this device for "${file.name}".`);
      }
      const headers: Record<string, string> = offset > 0 ? { Range: `bytes=${offset}-` } : {};
      const res = await share.fetch(route, { headers, signal }).catch((e: unknown) => {
        if (signal?.aborted) throw e;
        throw new UnreachableError('The other server did not answer.');
      });
      if (!res.ok || !res.body) throw await failure(res);
      // 200 instead of 206: the server sent the whole file, so the partial file is replaced
      const append = offset > 0 && res.status === 206;
      let written = append ? offset : 0;
      const body = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
      // not a byte more than announced reaches the disk
      const limit = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          written += chunk.length;
          if (written > file.size) {
            done(new PullError(`"${file.name}" is larger than announced.`));
            return;
          }
          onProgress?.(written);
          done(null, chunk);
        },
      });
      await pipeline(body, limit, fs.createWriteStream(part, { flags: append ? 'a' : 'w' })).catch(
        async (e: unknown) => {
          if (e instanceof PullError) await fs.promises.rm(part, { force: true });
          // `fetch` and `linkFetch` report a connection lost in the middle as a TypeError; a full disk is none
          if (signal?.aborted || !(e instanceof TypeError)) throw e;
          throw new UnreachableError('The other server did not answer.');
        },
      );
    }
    if (await matches(part, file, signal)) {
      onProgress?.(file.size);
      return part;
    }
    await fs.promises.rm(part, { force: true });
  }
  throw new PullError(`"${file.name}" arrived damaged (size or hash differs).`);
}
