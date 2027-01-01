import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import type { SongMeta } from '../db';
import {
  QueueContext,
  readOnlyQueueValue,
  type QueueContextValue,
  type QueueItem,
} from './queueContext';
import { useHostQueueValue } from './useHostQueueValue';
import { useIsPhoneClient } from './useIsPhoneClient';
import { usePhoneQueueRoom } from './usePhoneQueueRoom';
import { useSeparationPriority } from './useSeparationPriority';

/** The host's queue (source of truth: storage, tab sync, `commitQueue`). */
const HostQueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useHostQueueValue();
  useSeparationPriority(value.queue);
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};

/**
 * The TV page: read-only, the queue the host sent (`useTVReceiver`), empty until it arrives.
 * Mutations are no-ops; the TV never reads or writes the host's queue storage.
 */
const TvQueueProvider: React.FC<{
  children: React.ReactNode;
  remoteQueue: QueueItem[] | null;
}> = ({ children, remoteQueue }) => {
  const value = useMemo(() => readOnlyQueueValue(remoteQueue), [remoteQueue]);
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};

const noop = () => {};

/**
 * A phone: queue and now playing are the host's room state, changes go out as requests. Only
 * `queue.add`, `queue.add_next`, `queue.remove`, `queue.move` and `queue.clear` exist as requests; every other
 * operation is host-only and does nothing here.
 */
const PhoneQueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state, sendRequest } = usePhoneQueueRoom();

  const addToQueue = useCallback(
    (song: SongMeta) => {
      sendRequest({ type: 'queue.add', songId: song.id });
    },
    [sendRequest],
  );
  const addNext = useCallback(
    (song: SongMeta) => {
      sendRequest({ type: 'queue.add_next', songId: song.id });
    },
    [sendRequest],
  );
  const removeFromQueue = useCallback(
    (itemId: string) => {
      sendRequest({ type: 'queue.remove', itemId });
    },
    [sendRequest],
  );

  const queueRef = useRef(state.queue);
  useEffect(() => {
    queueRef.current = state.queue;
  });
  const moveItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      const item = queueRef.current[fromIndex];
      if (item) sendRequest({ type: 'queue.move', itemId: item.id, toIndex });
    },
    [sendRequest],
  );
  const clearQueue = useCallback(() => {
    sendRequest({ type: 'queue.clear' });
  }, [sendRequest]);

  const value = useMemo<QueueContextValue>(
    () => ({
      queue: state.queue,
      nowPlaying: state.nowPlaying,
      addToQueue,
      addNext,
      removeFromQueue,
      popNext: () => null,
      takeFromQueue: () => null,
      returnToQueue: noop,
      clearQueue,
      moveItem,
      replaceItem: noop,
      toggleQueueParticipant: noop,
      reorderQueueParticipant: noop,
      setNowPlaying: noop,
      playPlaylistNow: noop,
      appendCarriedItems: noop,
    }),
    [state.queue, state.nowPlaying, addToQueue, addNext, removeFromQueue, clearQueue, moveItem],
  );

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};

/**
 * Picks the provider for this window's role: phone (`?role=client`), TV (`remoteQueue` given, the
 * queue the host sent through `useTVReceiver`, null until it arrives) or host.
 */
export const QueueProvider: React.FC<{
  children: React.ReactNode;
  remoteQueue?: QueueItem[] | null;
}> = ({ children, remoteQueue }) => {
  const isClient = useIsPhoneClient();
  if (isClient) return <PhoneQueueProvider>{children}</PhoneQueueProvider>;
  if (remoteQueue !== undefined) {
    return <TvQueueProvider remoteQueue={remoteQueue}>{children}</TvQueueProvider>;
  }
  return <HostQueueProvider>{children}</HostQueueProvider>;
};
