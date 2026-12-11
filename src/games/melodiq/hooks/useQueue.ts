import React from 'react';
import { HostQueueProvider } from './HostQueueProvider';
import { PhoneQueueProvider } from './PhoneQueueProvider';
import { TvQueueProvider } from './TvQueueProvider';
import type { QueueItem } from './queueContext';

export { useQueue, type QueueItem } from './queueContext';

const isClient = new URLSearchParams(window.location.search).get('role') === 'client';

/**
 * Picks the provider for this window's role: phone (`?role=client`), TV (`remoteQueue` given, the
 * queue the host sent through `useTVReceiver`, null until it arrives) or host.
 */
export const QueueProvider: React.FC<{
  children: React.ReactNode;
  remoteQueue?: QueueItem[] | null;
}> = ({ children, remoteQueue }) => {
  if (isClient) return React.createElement(PhoneQueueProvider, { children });
  if (remoteQueue !== undefined) {
    return React.createElement(TvQueueProvider, { remoteQueue, children });
  }
  return React.createElement(HostQueueProvider, { children });
};
