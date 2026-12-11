import { useState, useCallback, useRef, createContext, useContext } from 'react';
import React from 'react';
import type { SongMeta } from '../db';
import type { ActivePlayer, MelodiqParticipant, MelodiqProfile } from '../types';
import type { QueueParticipantProfile } from '../logic/queueRoom';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { generateUUID } from '../../../lib/uuid';
import { enrichQueueParticipants } from '../logic/queueParticipantUtils';
import {
  appendEntry,
  moveEntry,
  prependEntry,
  removeEntry,
  reorderEntryParticipant,
  replaceEntrySong,
  toggleEntryParticipant,
} from '../logic/queueOps';
import { useMultiChannelSync } from '../../../modules/sync';
import { QUEUE_SYNC } from '../logic/syncChannels';
import { usePhoneQueueRoom } from './usePhoneQueueRoom';

function recordSongToHistory(song: SongMeta) {
  try {
    const history = storage.getJson<Array<{ id: string }>>(STORAGE_KEYS.SONG_HISTORY, []);
    const filtered = history.filter((item) => item.id !== song.id);
    const updated = [
      {
        id: song.id,
        title: song.title,
        artist: song.artist,
        year: song.year,
        playedAt: Date.now(),
      },
      ...filtered,
    ].slice(0, 50);
    storage.setJson(STORAGE_KEYS.SONG_HISTORY, updated);
  } catch {
    // History is a convenience; a storage failure must not block queueing the song
  }
}

const QUEUE_STORAGE_KEY = 'melodiq_queue';

const isClient = new URLSearchParams(window.location.search).get('role') === 'client';

export interface QueueItem {
  id: string;
  song: SongMeta;
  addedAt: number;
  requester?: string;
  requesterId?: string;
  participants?: MelodiqParticipant[];
}

/** Builds a queue entry with the currently active session participants attached. */
function createQueueItem(song: SongMeta, requester?: string, requesterId?: string): QueueItem {
  const activeSession = storage.getJson<ActivePlayer[]>(STORAGE_KEYS.ACTIVE_SESSION, []);
  const storedProfiles = storage.getJson<MelodiqProfile[]>(STORAGE_KEYS.PROFILES, []);
  return {
    id: generateUUID(),
    song,
    addedAt: Date.now(),
    requester,
    requesterId,
    participants: enrichQueueParticipants(activeSession, storedProfiles),
  };
}

interface QueueContextValue {
  queue: QueueItem[];
  nowPlaying: SongMeta | null;
  addToQueue: (song: SongMeta, requester?: string, requesterId?: string) => void;
  addNext: (song: SongMeta, requester?: string, requesterId?: string) => void;
  removeFromQueue: (itemId: string) => void;
  popNext: () => QueueItem | null;
  clearQueue: () => void;
  moveItem: (fromIndex: number, toIndex: number) => void;
  replaceItem: (itemId: string, newSong: SongMeta) => void;
  toggleQueueParticipant: (
    itemId: string,
    deviceId: string,
    profile: QueueParticipantProfile,
  ) => void;
  reorderQueueParticipant: (itemId: string, startIndex: number, endIndex: number) => void;
  setNowPlaying: (song: SongMeta | null) => void;
  playPlaylistNow: (songs: SongMeta[], requester?: string) => void;
}

const QueueContext = createContext<QueueContextValue | null>(null);

/** Queue sync message between host tabs of this device. */
type QueueSyncMessage =
  | { type: 'UPDATE_QUEUE'; payload: QueueItem[] }
  | { type: 'UPDATE_NOW_PLAYING'; payload: SongMeta | null };

/** `remoteQueue`: on the TV, the queue the host sent (`useTVReceiver`); shown instead of storage. */
export const QueueProvider: React.FC<{
  children: React.ReactNode;
  remoteQueue?: QueueItem[] | null;
}> = ({ children, remoteQueue }) => {
  const [queue, setQueue] = useState<QueueItem[]>(() => {
    if (isClient) return [];
    const stored = storage.get(QUEUE_STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  });
  const queueRef = useRef(queue);

  const [nowPlaying, setNowPlayingState] = useState<SongMeta | null>(() => {
    if (isClient) return null;
    const stored = storage.get(STORAGE_KEYS.NOW_PLAYING);
    return stored ? JSON.parse(stored) : null;
  });

  // Host tabs only. The channel lives with the provider; publishes while it is closed fall back to a
  // transient channel, so updates posted from outside the render cycle still go out (#427).
  const { publish: publishLocal } = useMultiChannelSync<QueueSyncMessage>({
    ...QUEUE_SYNC,
    enabled: !isClient,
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

  // Phones: queue and now playing are the host's room state; changes go out as requests
  const { state: phoneQueue, sendRequest } = usePhoneQueueRoom();

  const broadcastQueue = useCallback(
    (newQueue: QueueItem[]) => {
      if (!isClient) publishLocal({ type: 'UPDATE_QUEUE', payload: newQueue });
    },
    [publishLocal],
  );

  const broadcastNowPlaying = useCallback(
    (song: SongMeta | null) => {
      if (!isClient) publishLocal({ type: 'UPDATE_NOW_PLAYING', payload: song });
    },
    [publishLocal],
  );

  const syncNowPlaying = useCallback((song: SongMeta | null) => {
    setNowPlayingState(song);
    if (!isClient) {
      if (song) {
        storage.setJson(STORAGE_KEYS.NOW_PLAYING, song);
      } else {
        storage.remove(STORAGE_KEYS.NOW_PLAYING);
      }
    }
  }, []);

  const setNowPlaying = useCallback(
    (song: SongMeta | null) => {
      if (isClient) return; // Client cannot set now playing
      syncNowPlaying(song);
      broadcastNowPlaying(song);
    },
    [syncNowPlaying, broadcastNowPlaying],
  );

  // Host only. Computes the next queue from the latest one (ref, so several calls in one click
  // chain correctly), then sets state, persists and broadcasts exactly once.
  const commitQueue = useCallback(
    (updater: (prev: QueueItem[]) => readonly QueueItem[]) => {
      const prev = queueRef.current;
      const next = updater(prev) as QueueItem[];
      if (next === prev) return;
      queueRef.current = next;
      setQueue(next);
      storage.setJson(QUEUE_STORAGE_KEY, next);
      broadcastQueue(next);
    },
    [broadcastQueue],
  );

  const addToQueue = useCallback(
    (song: SongMeta, requester?: string, requesterId?: string) => {
      if (isClient) {
        sendRequest({ type: 'queue.add', songId: song.id });
        return;
      }
      // Duplicates are allowed on purpose, so the same song can be queued back-to-back.
      const newItem = createQueueItem(song, requester, requesterId);
      commitQueue((prev) => appendEntry(prev, newItem));
      recordSongToHistory(song);
    },
    [commitQueue, sendRequest],
  );

  const addNext = useCallback(
    (song: SongMeta, requester?: string, requesterId?: string) => {
      if (isClient) return;
      const newItem = createQueueItem(song, requester, requesterId);
      commitQueue((prev) => prependEntry(prev, newItem));
      recordSongToHistory(song);
    },
    [commitQueue],
  );

  const removeFromQueue = useCallback(
    (itemId: string) => {
      if (isClient) {
        sendRequest({ type: 'queue.remove', itemId });
        return;
      }
      commitQueue((prev) => removeEntry(prev, itemId));
    },
    [commitQueue, sendRequest],
  );

  const popNext = useCallback((): QueueItem | null => {
    // Phones show the host's queue; their own `queue` stays empty and storage is the host's
    if (isClient) return null;
    // Latest queue (ref) includes songs added in the same click (skip and requeue, #921)
    const nextItem = queueRef.current[0];
    if (!nextItem) return null;
    commitQueue((prev) => removeEntry(prev, nextItem.id));
    return {
      ...nextItem,
      song: {
        ...nextItem.song,
        requester: nextItem.requester,
      },
    };
  }, [commitQueue]);

  const clearQueue = useCallback(() => {
    if (isClient) return; // Client shouldn't clear entire queue usually
    commitQueue(() => []);
  }, [commitQueue]);

  const playPlaylistNow = useCallback(
    (songs: SongMeta[], requester?: string) => {
      const activeSession = storage.getJson<ActivePlayer[]>(STORAGE_KEYS.ACTIVE_SESSION, []);
      const storedProfiles = storage.getJson<MelodiqProfile[]>(STORAGE_KEYS.PROFILES, []);
      const enrichedSession = enrichQueueParticipants(activeSession, storedProfiles);

      const next: QueueItem[] = songs.map((song) => ({
        id: generateUUID(),
        song,
        addedAt: Date.now(),
        requester,
        participants: enrichedSession,
      }));
      commitQueue(() => next);

      // Dispatch an event to play the first song immediately
      if (next.length > 0) {
        const event = new CustomEvent('melodiq_play_playlist_trigger', { detail: next[0].song });
        window.dispatchEvent(event);
      }
    },
    [commitQueue],
  );

  const replaceItem = useCallback(
    (itemId: string, newSong: SongMeta) => {
      if (isClient) return;
      commitQueue((prev) => replaceEntrySong(prev, itemId, newSong));
    },
    [commitQueue],
  );

  const toggleQueueParticipant = useCallback(
    (itemId: string, deviceId: string, profile: QueueParticipantProfile) => {
      if (isClient) {
        sendRequest({ type: 'queue.toggle_participant', itemId, deviceId, profile });
        return;
      }
      commitQueue((prev) => toggleEntryParticipant(prev, itemId, deviceId, profile));
    },
    [commitQueue, sendRequest],
  );

  const reorderQueueParticipant = useCallback(
    (itemId: string, startIndex: number, endIndex: number) => {
      if (isClient) {
        sendRequest({ type: 'queue.reorder_participant', itemId, startIndex, endIndex });
        return;
      }
      commitQueue((prev) => reorderEntryParticipant(prev, itemId, startIndex, endIndex));
    },
    [commitQueue, sendRequest],
  );

  const moveItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (isClient) return;
      commitQueue((prev) => moveEntry(prev, fromIndex, toIndex));
    },
    [commitQueue],
  );

  const shownQueue = isClient ? phoneQueue.queue : (remoteQueue ?? queue);
  const shownNowPlaying = isClient ? phoneQueue.nowPlaying : nowPlaying;

  const value = React.useMemo<QueueContextValue>(
    () => ({
      queue: shownQueue,
      nowPlaying: shownNowPlaying,
      addToQueue,
      addNext,
      removeFromQueue,
      popNext,
      clearQueue,
      moveItem,
      replaceItem,
      toggleQueueParticipant,
      reorderQueueParticipant,
      setNowPlaying,
      playPlaylistNow,
    }),
    [
      shownQueue,
      shownNowPlaying,
      addToQueue,
      addNext,
      removeFromQueue,
      popNext,
      clearQueue,
      moveItem,
      replaceItem,
      toggleQueueParticipant,
      reorderQueueParticipant,
      setNowPlaying,
      playPlaylistNow,
    ],
  );

  return React.createElement(QueueContext.Provider, { value }, children);
};

const defaultQueueContext: QueueContextValue = {
  queue: [],
  nowPlaying: null,
  addToQueue: () => {},
  addNext: () => {},
  removeFromQueue: () => {},
  clearQueue: () => {},
  moveItem: () => {},
  popNext: () => null,
  setNowPlaying: () => {},
  playPlaylistNow: () => {},
  replaceItem: () => {},
  toggleQueueParticipant: () => {},
  reorderQueueParticipant: () => {},
};

export const useQueue = (): QueueContextValue => {
  const ctx = useContext(QueueContext);
  return ctx || defaultQueueContext;
};
