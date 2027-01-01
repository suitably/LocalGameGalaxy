/**
 * Songs of another of the owner's devices in this device's library (ADR-0015 decision 4, scope
 * `pull`): state and download, asked of this device's own server. Routes:
 * docs/tech/server-security.md §3b.
 */
import { companionRequest, jsonBody } from './companionHttp';
import { RELAYED_LIMIT_MS } from './companionRequest';
import type { PullItemState } from './libraryShareApi';

export interface RemoteDevice {
  hostId: string;
  name: string;
  state: 'unknown' | 'online' | 'away';
  reason: 'unreachable' | 'revoked' | 'not_paired' | null;
}

export type RemoteDownload = Pick<
  PullItemState,
  'id' | 'status' | 'bytesDone' | 'bytesTotal' | 'error'
>;

export interface RemoteLibraryStatus {
  /** Grows whenever the list of songs may have changed. */
  revision: number;
  devices: RemoteDevice[];
  download: RemoteDownload | null;
}

export const remoteLibraryApi = {
  status: () =>
    companionRequest<RemoteLibraryStatus>('/api/share/remote', { timeoutMs: RELAYED_LIMIT_MS }),
  download: (songId: string) =>
    companionRequest<RemoteDownload>('/api/share/remote/download', {
      ...jsonBody('POST', { songId }),
      timeoutMs: RELAYED_LIMIT_MS,
    }),
};
