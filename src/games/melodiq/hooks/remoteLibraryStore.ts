import { useSyncExternalStore } from 'react';
import type { RemoteDownload, RemoteLibraryStatus } from '../../../lib/companion/remoteLibraryApi';

/** The last answer about the other devices, for the song menu and a running song. */
let current: RemoteLibraryStatus | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setRemoteStatus(next: RemoteLibraryStatus | null): void {
  current = next;
  listeners.forEach((l) => l());
}

export const getRemoteStatus = (): RemoteLibraryStatus | null => current;

/** A started download, before the next status says so. */
export function noteRemoteDownload(download: RemoteDownload): void {
  setRemoteStatus({ revision: 0, devices: [], ...current, download });
}

export const useRemoteStatus = (): RemoteLibraryStatus | null =>
  useSyncExternalStore(subscribe, getRemoteStatus);
