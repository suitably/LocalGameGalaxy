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
