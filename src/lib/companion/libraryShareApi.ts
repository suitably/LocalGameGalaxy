/**
 * Library sharing between two companion servers (ADR-0015 decision 4): calls to this device's
 * own server. `/api/share/*` opens a share for one other device; `/api/share/pull/*` copies
 * chosen items from another server's share. Routes: docs/tech/server-security.md §3b.
 */
import { companionRequest, jsonBody } from './companionHttp';
import { RELAYED_LIMIT_MS } from './companionRequest';

type ShareItemKind = 'song' | 'tabletop';

export interface ShareStatus {
  active: boolean;
  expiresAt: number | null;
  /** A code is waiting; no device joined yet. */
  codePending: boolean;
  peer: { name: string; address: string; since: number } | null;
  /** What the other device enters to reach this server (`<LAN address>:<port>`). */
  address: string;
}

export interface ShareOpened {
  code: string;
  codeExpiresAt: number;
  expiresAt: number;
  address: string;
}

export interface PullManifestItem {
  kind: ShareItemKind;
  id: string;
  title: string;
  creator: string | null;
  folder: string;
  files: number;
  bytes: number;
  /** A folder with the copy's name already exists on this server. */
  folderExists: boolean;
}

export type PullItemStatus =
  'pending' | 'running' | 'done' | 'present' | 'differs' | 'error' | 'cancelled';

export interface PullItemState {
  kind: ShareItemKind;
  id: string;
  title: string;
  status: PullItemStatus;
  bytesDone: number;
  bytesTotal: number;
  error: string | null;
  /** Files left out because they are here with other content; an older server sends none. */
  differs?: string[];
}

export interface PullStatus {
  connected: boolean;
  source: { url: string; expiresAt: number } | null;
  running: boolean;
  items: PullItemState[];
}

const post = (value: unknown = {}) => jsonBody('POST', value);

export const libraryShareApi = {
  shareStatus: () => companionRequest<ShareStatus>('/api/share/status'),
  openShare: () => companionRequest<ShareOpened>('/api/share/open', post()),
  closeShare: () => companionRequest<ShareStatus>('/api/share/close', post()),

  pullStatus: () => companionRequest<PullStatus>('/api/share/pull/status'),
  connect: (address: string, code: string) =>
    companionRequest<PullStatus>('/api/share/pull/connect', {
      ...post({ address, code }),
      timeoutMs: RELAYED_LIMIT_MS,
    }),
  manifest: () =>
    companionRequest<{ items: PullManifestItem[] }>('/api/share/pull/manifest', {
      timeoutMs: RELAYED_LIMIT_MS,
    }).then((body) => body.items),
  start: (items: Pick<PullManifestItem, 'kind' | 'id'>[]) =>
    companionRequest<PullStatus>('/api/share/pull/start', {
      ...post({ items }),
      timeoutMs: RELAYED_LIMIT_MS,
    }),
  cancel: () => companionRequest<PullStatus>('/api/share/pull/cancel', post()),
  disconnect: () => companionRequest<PullStatus>('/api/share/pull/disconnect', post()),
};
