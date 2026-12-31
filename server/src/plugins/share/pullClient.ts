import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ShareFileWithHash, ShareItem, ShareItemDetail, ShareItemKind } from './manifest';
import { hashFile } from './hash';
import { isLanAddress } from './lan';
import { parseItemDetail, parseManifest, partPath } from './pullPlan';
import type { LinkOffer } from './pairing';
import { FINGERPRINT } from '../../core/hostLink/trustStore';
import type { LinkStatus } from '../../core/hostLink/entryState';

export interface RemoteShare {
  /** Origin of the sharing server, e.g. `http://192.168.1.20:3000`. */
  url: string;
  token: string;
  expiresAt: number;
}

/** What the other server gives when its owner remembers this one. */
interface ReceivedGrant {
  serverId: string;
  name: string;
  grantId: string;
  secret: string;
  scopes: string[];
  /** The other host's fingerprint; missing when either host cannot be paired. */
  link?: LinkOffer;
}

/** An error whose message may be shown to the owner as it is. */
export class PullError extends Error {}

/** The other server no longer accepts this one (revoked, or forgotten there). */
export class ForgottenError extends PullError {}

/** The other server cannot be reached right now; what was asked may work later. */
export class UnreachableError extends PullError {}

const REQUEST_TIMEOUT_MS = 15_000;
/** A list of devices does not wait long for one that is away. */
const LINK_TIMEOUT_MS = 3_000;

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
    throw new UnreachableError('The other server did not answer.');
  }
}

export const failure = async (res: Response): Promise<PullError> => {
  if (res.status === 401) return new PullError('The share has ended or the code was wrong.');
  if (res.status === 429) return new PullError('Too many attempts. Try again in a minute.');
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  const detail = typeof body?.error === 'string' ? `: ${body.error.slice(0, 200)}` : '';
  return new PullError(`The other server answered ${res.status}${detail}`);
};

export const auth = (share: RemoteShare) => ({ Authorization: `Bearer ${share.token}` });

const parseLink = (raw: unknown): LinkOffer | undefined => {
  const { fingerprint, nonce } = (raw ?? {}) as Record<string, unknown>;
  return typeof fingerprint === 'string' &&
    FINGERPRINT.test(fingerprint) &&
    typeof nonce === 'string' &&
    /^[0-9a-f]{32}$/.test(nonce)
    ? { fingerprint, nonce }
    : undefined;
};

const parseGrant = (raw: unknown): ReceivedGrant | undefined => {
  const g = raw as Record<string, unknown> | undefined;
  const { id, serverId, secret, name, scopes } = g ?? {};
  if ([id, serverId, secret].some((v) => typeof v !== 'string' || !v)) return undefined;
  return {
    serverId: serverId as string,
    grantId: id as string,
    secret: secret as string,
    name: typeof name === 'string' ? name.slice(0, 60) : '',
    scopes: Array.isArray(scopes) ? scopes.filter((s): s is string => typeof s === 'string') : [],
    link: parseLink(g?.link),
  };
};

const shareAnswer = async (url: string, res: Response) => {
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body?.token !== 'string' || typeof body.expiresAt !== 'number') {
    throw new PullError('The other server sent an unreadable answer.');
  }
  const share: RemoteShare = { url, token: body.token, expiresAt: body.expiresAt };
  return { share, grant: parseGrant(body.grant) };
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

interface RememberedGrant {
  id: string;
  grantId: string;
  secret: string;
}

/**
 * The secret is only sent after the server at this address said that it is the remembered one:
 * addresses in a home network change hands.
 */
async function expectHost(url: string, id: string, signal?: AbortSignal): Promise<void> {
  const known = await request(`${url}/api/share/host`, {}, signal);
  const answer = (await known.json().catch(() => null)) as { serverId?: unknown } | null;
  if (!known.ok || answer?.serverId !== id) {
    throw new UnreachableError('Another device answers at this address.');
  }
}

/** Whether the granting host still waits for its owner, or null when it cannot tell. */
export async function askLinkState(
  url: string,
  host: RememberedGrant,
): Promise<LinkStatus['state'] | null> {
  const signal = AbortSignal.timeout(LINK_TIMEOUT_MS);
  try {
    await expectHost(url, host.id, signal);
    const res = await request(
      `${url}/api/share/link`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: host.grantId, secret: host.secret }),
      },
      signal,
    );
    if (res.status === 401) return 'none';
    const { state } = (await res.json()) as { state?: unknown };
    return res.ok && (state === 'confirmed' || state === 'pending' || state === 'none')
      ? state
      : null;
  } catch {
    return null;
  }
}

/** Connects with a lasting grant. */
export async function openRememberedShare(
  url: string,
  host: RememberedGrant,
): Promise<RemoteShare> {
  await expectHost(url, host.id);
  const res = await postJson(`${url}/api/share/session`, {
    id: host.grantId,
    secret: host.secret,
  });
  if (res.status === 401)
    throw new ForgottenError('The other device no longer remembers this one.');
  if (!res.ok) throw await failure(res);
  return (await shareAnswer(url, res)).share;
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
      throw new UnreachableError('The other server did not answer.');
    },
  );
  if (!res.ok) throw await failure(res);
  const detail = parseItemDetail(await res.json().catch(() => null));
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

const matches = async (file: string, expected: ShareFileWithHash): Promise<boolean> =>
  (await sizeOf(file)) === expected.size && (await hashFile(file)) === expected.sha256;

export interface DownloadOptions {
  signal?: AbortSignal;
  /** Called with the number of bytes now on disk for this file (also for resumed bytes). */
  onProgress?: (bytes: number) => void;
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
  { signal, onProgress }: DownloadOptions = {},
): Promise<string> {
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
        throw new UnreachableError('The other server did not answer.');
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
      await pipeline(body, fs.createWriteStream(part, { flags: append ? 'a' : 'w' })).catch(
        (e: unknown) => {
          // `fetch` reports a connection lost in the middle as a TypeError; a full disk is none
          if (signal?.aborted || !(e instanceof TypeError)) throw e;
          throw new UnreachableError('The other server did not answer.');
        },
      );
    }
    if (await matches(part, file)) {
      onProgress?.(file.size);
      return part;
    }
    await fs.promises.rm(part, { force: true });
  }
  throw new PullError(`"${file.name}" arrived damaged (size or hash differs).`);
}
