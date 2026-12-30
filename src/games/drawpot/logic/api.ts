/**
 * Client for the draw pot API [ID: DRAWPOT-API]
 *
 * Two backends serve the same API (`server/src/plugins/drawpot/core/http.ts`):
 * - `cloud`: the Cloudflare worker. The hosted site calls its own origin (so PR previews use
 *   their own pots); the Android app, `npm run dev` and self-hosted copies call the public site,
 *   unless `VITE_DRAWPOT_API` names another origin.
 * - `companion`: the user's Nexumia server (plugin `drawpot`). Creating needs its token; links
 *   carry the server address as `?server=` so participants reach the same server.
 */
import { hostedApiOrigin, isWorkerHost } from '../../../lib/hostedApi';
import { fetchInTime } from '../../../lib/companion/companionRequest';
import { getHelperToken } from '../../../lib/companion/companionSettings';
import { isRecord } from '../../../lib/utils/isRecord';
import {
  isAdminView,
  isCreateResponse,
  isDeleted,
  isDrawList,
  isDrawResponse,
  isPublicView,
} from './answers';
import type {
  CreateDrawPotInput,
  DrawPotAdminAction,
  DrawPotError,
  DrawPotErrorCode,
} from '../../../../server/src/plugins/drawpot/core/types';

export type {
  CreateDrawPotInput,
  DrawPotAdminView,
  DrawPotErrorCode,
  DrawPotPublicView,
  DrawPotSettings,
  DrawPotEntry,
  DrawRecord,
  DrawPotMode,
} from '../../../../server/src/plugins/drawpot/core/types';

export type DrawPotBackend = { kind: 'cloud' } | { kind: 'companion'; url: string };
export const CLOUD_BACKEND: DrawPotBackend = { kind: 'cloud' };

export { isWorkerHost };

function apiOrigin(): string {
  return hostedApiOrigin(import.meta.env.VITE_DRAWPOT_API as string | undefined);
}

const trimUrl = (url: string) => url.replace(/\/+$/, '');

/** `?server=` value → backend; anything but an http(s) URL means the cloud. */
export function backendFromServer(server: string | null | undefined): DrawPotBackend {
  if (!server) return CLOUD_BACKEND;
  try {
    const url = new URL(server);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return CLOUD_BACKEND;
    return { kind: 'companion', url: trimUrl(url.origin + url.pathname) };
  } catch {
    return CLOUD_BACKEND;
  }
}

export const serverOf = (b: DrawPotBackend): string | undefined =>
  b.kind === 'companion' ? b.url : undefined;

/** Whether people outside this network can reach the server (public https address). */
export function isPublicServerUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:') return false;
    return !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)|\.local$/.test(
      hostname,
    );
  } catch {
    return false;
  }
}

/** In-app path of a pot page, with `?server=` for companion pots. */
export function potPath(page: 'p' | 'admin', potId: string, server?: string): string {
  return `/games/drawpot/${page}/${potId}${server ? `?server=${encodeURIComponent(server)}` : ''}`;
}

export const participantLink = (potId: string, backend: DrawPotBackend): string =>
  `${apiOrigin()}${potPath('p', potId, serverOf(backend))}`;

/** Host link; the key sits in the fragment, which browsers never send to a server. */
export const adminLink = (potId: string, adminKey: string, backend: DrawPotBackend): string =>
  `${apiOrigin()}${potPath('admin', potId, serverOf(backend))}#key=${encodeURIComponent(adminKey)}`;

export class DrawPotApiError extends Error {
  readonly code: DrawPotErrorCode | 'network';
  readonly status: number;
  readonly payload?: DrawPotError;

  constructor(code: DrawPotErrorCode | 'network', status: number, payload?: DrawPotError) {
    super(code);
    this.code = code;
    this.status = status;
    this.payload = payload;
  }
}

/** The refusal in an answer; draws it names are dropped when they are malformed. */
function refusalOf(body: unknown): DrawPotError {
  const { error, myDraws } = isRecord(body) ? body : {};
  return {
    error: typeof error === 'string' ? (error as DrawPotErrorCode) : 'unavailable',
    ...(isDrawList(myDraws) ? { myDraws } : {}),
  };
}

/**
 * A successful answer that `isAnswer` refuses counts as a failed server (502): nothing of it is
 * shown or stored, and what the request asked for may have happened.
 */
async function request<T>(
  backend: DrawPotBackend,
  path: string,
  isAnswer: (body: unknown) => body is T,
  init: RequestInit = {},
): Promise<T> {
  const base = backend.kind === 'cloud' ? apiOrigin() : backend.url;
  const headers = { 'Content-Type': 'application/json', ...(init.headers ?? {}) };
  // no connection, no answer in time, or one that broke off
  const { res, body } = await fetchInTime(
    `${base}/api/drawpot${path}`,
    { ...init, headers },
    async (res) => {
      const body: unknown = await res.json().catch((e: unknown) => {
        if (e instanceof SyntaxError) return {};
        throw e;
      });
      return { res, body };
    },
  ).catch(() => {
    throw new DrawPotApiError('network', 0);
  });
  if (!res.ok) {
    const err = refusalOf(body);
    throw new DrawPotApiError(res.status === 401 ? 'forbidden' : err.error, res.status, err);
  }
  if (!isAnswer(body)) throw new DrawPotApiError('unavailable', 502);
  return body;
}

const admin = (adminKey: string) => ({ 'X-Admin-Key': adminKey });

function creatorAuth(backend: DrawPotBackend): Record<string, string> {
  const token = backend.kind === 'companion' ? getHelperToken() : '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const drawPotApi = {
  create: (b: DrawPotBackend, input: CreateDrawPotInput) =>
    request(b, '', isCreateResponse, {
      method: 'POST',
      headers: creatorAuth(b),
      body: JSON.stringify(input),
    }),
  /** Without a participant id the server answers as to somebody who has not drawn. */
  view: (b: DrawPotBackend, potId: string, participantId?: string) =>
    request(
      b,
      `/${potId}${participantId ? `?participant=${encodeURIComponent(participantId)}` : ''}`,
      isPublicView,
    ),
  /** `requestId` names one tap: sent again, the server answers with the draw it already made. */
  draw: (
    b: DrawPotBackend,
    potId: string,
    draw: { participantId: string; identityId?: string; requestId: string },
  ) => request(b, `/${potId}/draw`, isDrawResponse, { method: 'POST', body: JSON.stringify(draw) }),
  adminView: (b: DrawPotBackend, potId: string, adminKey: string) =>
    request(b, `/${potId}/admin`, isAdminView, { headers: admin(adminKey) }),
  adminAction: (b: DrawPotBackend, potId: string, adminKey: string, action: DrawPotAdminAction) =>
    request(b, `/${potId}/admin`, isAdminView, {
      method: 'POST',
      headers: admin(adminKey),
      body: JSON.stringify({ action }),
    }),
  remove: (b: DrawPotBackend, potId: string, adminKey: string) =>
    request(b, `/${potId}`, isDeleted, { method: 'DELETE', headers: admin(adminKey) }),
};
