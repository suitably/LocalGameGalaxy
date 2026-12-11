import React from 'react';
import { QueueContext } from './queueContext';
import { useHostQueueValue } from './useHostQueueValue';

/** The host's queue (source of truth: storage, tab sync, `commitQueue`). */
export const HostQueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <QueueContext.Provider value={useHostQueueValue()}>{children}</QueueContext.Provider>
);
