import React, { useCallback, useMemo } from 'react';
import type { SongMeta } from '../db';
import { QueueContext, type QueueContextValue } from './queueContext';
import { usePhoneQueueRoom } from './usePhoneQueueRoom';

const noop = () => {};

/**
 * A phone: queue and now playing are the host's room state, changes go out as requests. Only
 * `queue.add` and `queue.remove` exist as requests; every other operation is host-only and does
 * nothing here.
 */
export const PhoneQueueProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state, sendRequest } = usePhoneQueueRoom();

  const addToQueue = useCallback(
    (song: SongMeta) => {
      sendRequest({ type: 'queue.add', songId: song.id });
    },
    [sendRequest],
  );
  const removeFromQueue = useCallback(
    (itemId: string) => {
      sendRequest({ type: 'queue.remove', itemId });
    },
    [sendRequest],
  );

  const value = useMemo<QueueContextValue>(
    () => ({
      queue: state.queue,
      nowPlaying: state.nowPlaying,
      addToQueue,
      addNext: noop,
      removeFromQueue,
      popNext: () => null,
      clearQueue: noop,
      moveItem: noop,
      replaceItem: noop,
      toggleQueueParticipant: noop,
      reorderQueueParticipant: noop,
      setNowPlaying: noop,
      playPlaylistNow: noop,
    }),
    [state.queue, state.nowPlaying, addToQueue, removeFromQueue],
  );

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
};
