import React, { useMemo } from 'react';
import { QueueContext, readOnlyQueueValue, type QueueItem } from './queueContext';

/**
 * The TV page: read-only, the queue the host sent (`useTVReceiver`), empty until it arrives.
 * Mutations are no-ops; the TV never reads or writes the host's queue storage.
 */
export const TvQueueProvider: React.FC<{
  children: React.ReactNode;
  remoteQueue: QueueItem[] | null;
}> = ({ children, remoteQueue }) => {
  const value = useMemo(() => readOnlyQueueValue(remoteQueue), [remoteQueue]);
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};
