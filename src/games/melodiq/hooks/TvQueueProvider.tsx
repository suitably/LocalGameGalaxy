import React, { useMemo } from 'react';
import { QueueContext, type QueueItem } from './queueContext';
import { useHostQueueValue } from './useHostQueueValue';

/**
 * The TV window: the host queue API, but the queue shown is the one the host sent
 * (`useTVReceiver`) once it arrived.
 */
export const TvQueueProvider: React.FC<{
  children: React.ReactNode;
  remoteQueue: QueueItem[] | null;
}> = ({ children, remoteQueue }) => {
  const hostValue = useHostQueueValue();
  const value = useMemo(
    () => ({ ...hostValue, queue: remoteQueue ?? hostValue.queue }),
    [hostValue, remoteQueue],
  );
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};
