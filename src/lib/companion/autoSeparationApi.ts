/**
 * Automatic separation (ADR-0015 decision 4, scope `process`): the setting and the queue this
 * device's own server keeps. Routes: docs/tech/server-security.md §3b.
 */
import { companionRequest, jsonBody } from './companionHttp';
import { RELAYED_LIMIT_MS } from './companionRequest';
import type { RemoteSeparationBlock } from './remoteSeparationApi';

export type AutoSeparationBlock = RemoteSeparationBlock | 'no_device' | 'choose_device' | 'busy';

export interface AutoSeparationItem {
  songId: string;
  title: string;
  artist: string;
  state: 'running' | 'waiting' | 'failed';
  error: string | null;
}

export interface AutoSeparationStatus {
  enabled: boolean;
  paused: boolean;
  /** The chosen device; null: the only one that can separate. */
  hostId: string | null;
  blocked: AutoSeparationBlock | null;
  waiting: number;
  runningOn: string | null;
  items: AutoSeparationItem[];
}

const BASE = '/api/share/pull/auto';
const item = (songId: string) => `${BASE}/items/${encodeURIComponent(songId)}`;

export const autoSeparationApi = {
  status: () => companionRequest<AutoSeparationStatus>(BASE),
  /** How many songs turning the setting on would queue; reads the whole library. */
  backlog: () =>
    companionRequest<{ count: number }>(`${BASE}/backlog`, { timeoutMs: RELAYED_LIMIT_MS }).then(
      (body) => body.count,
    ),
  configure: (change: { enabled?: boolean; paused?: boolean; hostId?: string | null }) =>
    companionRequest<AutoSeparationStatus>(BASE, {
      ...jsonBody('PUT', change),
      timeoutMs: RELAYED_LIMIT_MS,
    }),
  /** The songs of the play queue, next first: they are separated before the others. */
  prioritize: (songIds: string[]) =>
    companionRequest<{ ok: boolean }>(`${BASE}/priority`, jsonBody('PUT', { songIds })),
  remove: (songId: string) =>
    companionRequest<AutoSeparationStatus>(item(songId), { method: 'DELETE' }),
  retry: (songId: string) =>
    companionRequest<AutoSeparationStatus>(`${item(songId)}/retry`, { method: 'POST' }),
};
