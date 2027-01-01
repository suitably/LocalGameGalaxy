import fs from 'node:fs';
import { Readable } from 'node:stream';
import { NOT_PAIRED } from '../../../core/hostLink/app';
import type { LinkRequest } from '../../../core/hostLink/client';
import { readCappedJson } from '../../../utils/cappedBody';
import { failure, PullError, UnreachableError, type RemoteShare } from '../pullClient';
import type {
  ProcessCapability,
  ProcessRequestBody,
  ProcessRequestView,
  ProcessRequestState,
} from './types';

/**
 * The calls of the asking server. The other one is not trusted: what it answers is read field by
 * field.
 */

/** The other server's session ended (it restarted, or forgot this device): open a new one. */
export class SessionEnded extends PullError {}
/** The other server does not know the request any more. */
export class RequestGone extends PullError {}
/** The other server has no room for another request. */
export class Busy extends PullError {}

const CALL_TIMEOUT_MS = 60_000;
/** A request's view names the files still missing. */
const MAX_VIEW_BYTES = 2 * 1024 * 1024;

async function call(
  share: RemoteShare,
  path: string,
  init: LinkRequest = {},
  timeoutMs: number | null = CALL_TIMEOUT_MS,
): Promise<unknown> {
  const signals = [init.signal, timeoutMs ? AbortSignal.timeout(timeoutMs) : null];
  const res = await share
    .fetch(`/api/share/process${path}`, {
      ...init,
      signal: AbortSignal.any(signals.filter((s): s is AbortSignal => !!s)),
    })
    .catch((e: unknown) => {
      if (init.signal?.aborted) throw e;
      throw new UnreachableError('The other device did not answer.');
    });
  if (res.status === 401) throw new SessionEnded('The other device no longer remembers this one.');
  if (res.status === 404) throw new RequestGone('The other device does not know this request.');
  if (res.status === 429 || res.status === 403 || res.status === 409 || res.status === 413) {
    const body = (await readCappedJson(res)) as { error?: unknown; code?: unknown } | null;
    if (body?.code === NOT_PAIRED) {
      throw new SessionEnded('The other device no longer remembers this one.');
    }
    const Refusal = res.status === 429 ? Busy : PullError;
    if (typeof body?.error === 'string') throw new Refusal(body.error.slice(0, 300));
  }
  if (!res.ok) throw await failure(res);
  const answer = await readCappedJson(res, MAX_VIEW_BYTES);
  if (answer === null) throw new UnreachableError('The other device sent an unreadable answer.');
  return answer;
}

const STATES: ProcessRequestState[] = [
  'upload',
  'queued',
  'running',
  'done',
  'failed',
  'cancelled',
];

function parseView(body: unknown): ProcessRequestView {
  const v = (body ?? {}) as Record<string, unknown>;
  const state = STATES.find((s) => s === v.state);
  if (typeof v.id !== 'string' || !state) {
    throw new PullError('The other device sent an unreadable answer.');
  }
  const stems = v.stems as Record<string, unknown> | null;
  return {
    id: v.id.slice(0, 64),
    state,
    progress: Math.min(100, Math.max(0, Number(v.progress) || 0)),
    error: typeof v.error === 'string' ? v.error.slice(0, 300) : null,
    missing: Array.isArray(v.missing) ? v.missing.filter((n) => typeof n === 'string') : [],
    songId: typeof v.songId === 'string' ? v.songId.slice(0, 128) : null,
    stems:
      typeof stems?.vocals === 'string' && typeof stems.instrumental === 'string'
        ? { vocals: stems.vocals, instrumental: stems.instrumental }
        : null,
  };
}

/** Whether the other server takes requests of this device. An older one has no such route. */
export async function fetchCapability(share: RemoteShare): Promise<ProcessCapability | null> {
  try {
    const body = (await call(share, '', {}, 15_000)) as Partial<ProcessCapability> | null;
    const reasons = ['not_allowed', 'not_installed', 'no_library'] as const;
    return {
      available: body?.available === true,
      reason: reasons.find((r) => r === body?.reason) ?? null,
      types: ['separate'],
      maxBytes: Number(body?.maxBytes) || 0,
    };
  } catch (e: unknown) {
    if (e instanceof RequestGone) return null;
    throw e;
  }
}

const request = (id: string): string => `/requests/${encodeURIComponent(id)}`;

export const createRequest = async (share: RemoteShare, body: ProcessRequestBody) =>
  parseView(
    await call(
      share,
      '/requests',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      // it hashes its songs of that size first
      5 * CALL_TIMEOUT_MS,
    ),
  );

export const requestStatus = async (share: RemoteShare, id: string) =>
  parseView(await call(share, request(id)));

export const startRequest = async (share: RemoteShare, id: string) =>
  parseView(await call(share, `${request(id)}/start`, { method: 'POST' }));

export const cancelRequest = async (share: RemoteShare, id: string) =>
  parseView(await call(share, request(id), { method: 'DELETE' }));

export async function uploadFile(
  share: RemoteShare,
  id: string,
  file: { name: string; path: string; size: number },
  { signal, onProgress }: { signal: AbortSignal; onProgress: (bytes: number) => void },
): Promise<void> {
  let sent = 0;
  const source = fs.createReadStream(file.path);
  async function* counted() {
    for await (const chunk of source) {
      sent += (chunk as Buffer).length;
      onProgress(sent);
      yield chunk as Buffer;
    }
  }
  await call(
    share,
    `${request(id)}/files?name=${encodeURIComponent(file.name)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': `${file.size}` },
      body: Readable.toWeb(Readable.from(counted())) as ReadableStream<Uint8Array>,
      signal,
    },
    null,
  ).finally(() => source.destroy());
}
