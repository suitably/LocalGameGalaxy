import { createContext, useContext } from 'react';
import type { SongMeta } from '../db';
import type { MelodiqParticipant } from '../types';
import type { ToggleParticipantProfile } from '../logic/queueParticipantUtils';

export interface QueueItem {
  id: string;
  song: SongMeta;
  addedAt: number;
  requester?: string;
  requesterId?: string;
  participants?: MelodiqParticipant[];
}

export interface QueueContextValue {
  queue: QueueItem[];
  nowPlaying: SongMeta | null;
  addToQueue: (song: SongMeta, requester?: string, requesterId?: string) => void;
  addNext: (song: SongMeta, requester?: string, requesterId?: string) => void;
  removeFromQueue: (itemId: string) => void;
  popNext: () => QueueItem | null;
  /** Host only: takes this entry off the queue, wherever it is; null when it is not there. */
  takeFromQueue: (itemId: string) => QueueItem | null;
  /** Host only: a taken entry whose song could not start is the head again (#2257). */
  returnToQueue: (item: QueueItem) => void;
  clearQueue: () => void;
  moveItem: (fromIndex: number, toIndex: number) => void;
  replaceItem: (itemId: string, newSong: SongMeta) => void;
  toggleQueueParticipant: (
    itemId: string,
    deviceId: string,
    profile: ToggleParticipantProfile,
  ) => void;
  reorderQueueParticipant: (itemId: string, startIndex: number, endIndex: number) => void;
  setNowPlaying: (song: SongMeta | null) => void;
  playPlaylistNow: (songs: SongMeta[], requester?: string) => void;
  /** Host only: appends entries taken over from the previous host (`logic/queueCarry.ts`). */
  appendCarriedItems: (items: QueueItem[]) => void;
}

export const QueueContext = createContext<QueueContextValue | null>(null);

const defaultQueueContext: QueueContextValue = {
  queue: [],
  nowPlaying: null,
  addToQueue: () => {},
  addNext: () => {},
  removeFromQueue: () => {},
  clearQueue: () => {},
  moveItem: () => {},
  popNext: () => null,
  takeFromQueue: () => null,
  returnToQueue: () => {},
  setNowPlaying: () => {},
  playPlaylistNow: () => {},
  appendCarriedItems: () => {},
  replaceItem: () => {},
  toggleQueueParticipant: () => {},
  reorderQueueParticipant: () => {},
};

/**
 * The TV's queue value: the queue the host sent (`QUEUE_UPDATE`, empty until it arrives) and no
 * mutations. The TV never runs the host queue (host storage, `QUEUE_SYNC`).
 */
export const readOnlyQueueValue = (queue: QueueItem[] | null): QueueContextValue => ({
  ...defaultQueueContext,
  queue: queue ?? [],
});

export const useQueue = (): QueueContextValue => {
  const ctx = useContext(QueueContext);
  return ctx || defaultQueueContext;
};
