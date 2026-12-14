import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import type { SongMeta } from '../db';
import { QueueContext, type QueueContextValue } from './queueContext';
import { usePhoneQueueRoom } from './usePhoneQueueRoom';

const noop = () => {};

/**
 * A phone: queue and now playing are the host's room state, changes go out as requests. Only
 * `queue.add`, `queue.add_next`, `queue.remove`, `queue.move` and `queue.clear` exist as requests; every other
 * operation is host-only and does nothing here.
 */
export const PhoneQueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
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
      clearQueue,
      moveItem,
      replaceItem: noop,
      toggleQueueParticipant: noop,
      reorderQueueParticipant: noop,
      setNowPlaying: noop,
      playPlaylistNow: noop,
    }),
    [state.queue, state.nowPlaying, addToQueue, addNext, removeFromQueue, clearQueue, moveItem],
  );

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};
