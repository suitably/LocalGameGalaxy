/**
 * Vocal separation on another of the owner's servers (ADR-0015 decision 4, scope `process`):
 * calls to this device's own server, which sends the song and fetches the stems back.
 * Routes: docs/tech/server-security.md §3b.
 */
import { companionRequest, jsonBody } from './companionHttp';
import { RELAYED_LIMIT_MS } from './companionRequest';

export type RemoteSeparationBlock =
  | 'not_allowed'
  | 'not_installed'
  | 'no_library'
  | 'unreachable'
  | 'forgotten'
  | 'not_paired'
  | 'unsupported';

export interface RemoteSeparationHost {
  hostId: string;
  name: string;
  available: boolean;
  reason: RemoteSeparationBlock | null;
}

type RemoteSeparationState =
  'sending' | 'queued' | 'running' | 'fetching' | 'cancelling' | 'done' | 'failed' | 'cancelled';

export interface RemoteSeparationTask {
  songId: string;
  hostName: string;
  state: RemoteSeparationState;
  /** The other server does not answer; this one asks again later. */
  unreachable: boolean;
  progress: number;
  bytesDone: number;
  bytesTotal: number;
  error: string | null;
}

export const remoteSeparationApi = {
  /** Asks every remembered server, so it may take as long as the slowest one. */
  hosts: () =>
    companionRequest<{ hosts: RemoteSeparationHost[] }>('/api/share/pull/process/hosts', {
      timeoutMs: RELAYED_LIMIT_MS,
    }).then((body) => body.hosts),
  tasks: () =>
    companionRequest<{ tasks: RemoteSeparationTask[] }>('/api/share/pull/process').then(
      (body) => body.tasks,
    ),
  start: (songId: string, hostId: string) =>
    companionRequest<RemoteSeparationTask>(
      '/api/share/pull/process',
      jsonBody('POST', { songId, hostId }),
    ),
  cancel: (songId: string) =>
    companionRequest<RemoteSeparationTask>(
      `/api/share/pull/process/${encodeURIComponent(songId)}`,
      { method: 'DELETE' },
    ),
};
