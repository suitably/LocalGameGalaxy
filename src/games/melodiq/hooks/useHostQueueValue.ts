import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import type { SongMeta } from '../db';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import {
  appendEntry,
  moveEntry,
  prependEntry,
  removeEntry,
  reorderEntryParticipant,
  replaceEntrySong,
  toggleEntryParticipant,
} from '../logic/queueOps';
import { appendCarried } from '../logic/queueCarry';
import { callPlayPlaylistSong } from '../logic/playbackActions';
import { useMultiChannelSync } from '../../../modules/sync';
import { QUEUE_SYNC } from '../logic/syncChannels';
import type { ToggleParticipantProfile } from '../logic/queueParticipantUtils';
import type { QueueContextValue, QueueItem } from './queueContext';
import { useEnsureProfilesStored } from './useProfiles';
import { createPlaylistItems, createQueueItem, recordSongToHistory } from './queueItems';
import { isQueueEntry, readList, readNowPlaying } from '../logic/persistedState';

/** Queue sync message between host tabs of this device. */
type QueueSyncMessage =
  | { type: 'UPDATE_QUEUE'; payload: QueueItem[] }
  | { type: 'UPDATE_NOW_PLAYING'; payload: SongMeta | null };

/** The host's queue: state, storage, sync between this device's tabs and every mutation. */
export function useHostQueueValue(): QueueContextValue {
  // New entries start with the first profile when nobody sang yet: it must exist in storage
  useEnsureProfilesStored();
  const [queue, setQueue] = useState<QueueItem[]>(() => {
    return readList(STORAGE_KEYS.QUEUE, isQueueEntry) ?? [];
  });
  const queueRef = useRef(queue);
  const isMountedRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [nowPlaying, setNowPlayingState] = useState<SongMeta | null>(() => {
    return readNowPlaying(STORAGE_KEYS.NOW_PLAYING);
  });

  // The channel lives with the provider; publishes while it is closed fall back to a transient
  // channel, so updates posted from outside the render cycle still go out (#427).
  const { publish: publishLocal } = useMultiChannelSync<QueueSyncMessage>({
    ...QUEUE_SYNC,
    selfEcho: false,
    onMessage: (message) => {
      if (message.type === 'UPDATE_QUEUE') {
        queueRef.current = message.payload;
        setQueue(message.payload);
      } else if (message.type === 'UPDATE_NOW_PLAYING') {
        setNowPlayingState(message.payload);
      }
    },
  });

  const setNowPlaying = useCallback(
    (song: SongMeta | null) => {
      setNowPlayingState(song);
      if (song) {
        storage.setJson(STORAGE_KEYS.NOW_PLAYING, song);
      } else {
        storage.remove(STORAGE_KEYS.NOW_PLAYING);
      }
      publishLocal({ type: 'UPDATE_NOW_PLAYING', payload: song });
    },
    [publishLocal],
  );

  // Computes the next queue from the latest one (ref, so several calls in one click chain
  // correctly), then sets state, persists and broadcasts exactly once.
  const commitQueue = useCallback(
    (updater: (prev: QueueItem[]) => readonly QueueItem[]) => {
      const prev = queueRef.current;
      const next = updater(prev) as QueueItem[];
      if (next === prev) return;
      queueRef.current = next;
      setQueue(next);
      storage.setJson(STORAGE_KEYS.QUEUE, next);
      publishLocal({ type: 'UPDATE_QUEUE', payload: next });
    },
    [publishLocal],
  );

  const addToQueue = useCallback(
    (song: SongMeta, requester?: string, requesterId?: string) => {
      // Duplicates are allowed on purpose, so the same song can be queued back-to-back.
      const newItem = createQueueItem(song, requester, requesterId);
      commitQueue((prev) => appendEntry(prev, newItem));
      recordSongToHistory(song);
    },
    [commitQueue],
  );

  const addNext = useCallback(
    (song: SongMeta, requester?: string, requesterId?: string) => {
      const newItem = createQueueItem(song, requester, requesterId);
      commitQueue((prev) => prependEntry(prev, newItem));
      recordSongToHistory(song);
    },
    [commitQueue],
  );

  const removeFromQueue = useCallback(
    (itemId: string) => commitQueue((prev) => removeEntry(prev, itemId)),
    [commitQueue],
  );

  const takeFromQueue = useCallback(
    (itemId: string): QueueItem | null => {
      const item = queueRef.current.find((entry) => entry.id === itemId);
      if (!item) return null;
      commitQueue((prev) => removeEntry(prev, itemId));
      return { ...item, song: { ...item.song, requester: item.requester } };
    },
    [commitQueue],
  );

  const popNext = useCallback((): QueueItem | null => {
    // Latest queue (ref) includes songs added in the same click (skip and requeue, #921)
    const head = queueRef.current[0];
    return head ? takeFromQueue(head.id) : null;
  }, [takeFromQueue]);

  const returnToQueue = useCallback(
    (item: QueueItem) => {
      // The start outlived this provider: the stored queue may have changed since
      if (!isMountedRef.current) {
        queueRef.current = readList(STORAGE_KEYS.QUEUE, isQueueEntry) ?? [];
      }
      commitQueue((prev) => prependEntry(prev, item));
    },
    [commitQueue],
  );

  const clearQueue = useCallback(() => commitQueue(() => []), [commitQueue]);

  const playPlaylistNow = useCallback(
    (songs: SongMeta[], requester?: string) => {
      const next = createPlaylistItems(songs, requester);
      commitQueue(() => next);
      // Play the first song immediately
      if (next.length > 0) callPlayPlaylistSong(next[0].song);
    },
    [commitQueue],
  );

  const replaceItem = useCallback(
    (itemId: string, newSong: SongMeta) =>
      commitQueue((prev) => replaceEntrySong(prev, itemId, newSong)),
    [commitQueue],
  );

  // Phones change singers through `useSongParticipants` (`participants.*` requests)
  const toggleQueueParticipant = useCallback(
    (itemId: string, deviceId: string, profile: ToggleParticipantProfile) =>
      commitQueue((prev) => toggleEntryParticipant(prev, itemId, deviceId, profile)),
    [commitQueue],
  );

  const reorderQueueParticipant = useCallback(
    (itemId: string, startIndex: number, endIndex: number) =>
      commitQueue((prev) => reorderEntryParticipant(prev, itemId, startIndex, endIndex)),
    [commitQueue],
  );

  const moveItem = useCallback(
    (fromIndex: number, toIndex: number) =>
      commitQueue((prev) => moveEntry(prev, fromIndex, toIndex)),
    [commitQueue],
  );

  const appendCarriedItems = useCallback(
    (items: QueueItem[]) => commitQueue((prev) => appendCarried(prev, items)),
    [commitQueue],
  );

  return useMemo<QueueContextValue>(
    () => ({
      queue,
      nowPlaying,
      addToQueue,
      addNext,
      removeFromQueue,
      popNext,
      takeFromQueue,
      returnToQueue,
      clearQueue,
      moveItem,
      replaceItem,
      toggleQueueParticipant,
      reorderQueueParticipant,
      setNowPlaying,
      playPlaylistNow,
      appendCarriedItems,
    }),
    [
      queue,
      nowPlaying,
      addToQueue,
      addNext,
      removeFromQueue,
      popNext,
      takeFromQueue,
      returnToQueue,
      clearQueue,
      moveItem,
      replaceItem,
      toggleQueueParticipant,
      reorderQueueParticipant,
      setNowPlaying,
      playPlaylistNow,
      appendCarriedItems,
    ],
  );
}
