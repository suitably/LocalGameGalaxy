import type { SongMeta } from '../db';
import type { MelodiqProfile } from '../types';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { generateUUID } from '../../../lib/uuid';
import { loadStartingSingers } from '../logic/lastSingers';
import { getConnectedSingerIds } from './connectedSingerIds';
import { withRequesterSinger } from '../logic/queueParticipantUtils';
import { enrichQueueParticipants } from '../logic/queueParticipantUtils';
import type { QueueItem } from './queueContext';

export function recordSongToHistory(song: SongMeta) {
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

/** Builds a queue entry that starts with the last singers (see `logic/lastSingers.ts`). */
export function createQueueItem(
  song: SongMeta,
  requester?: string,
  requesterId?: string,
): QueueItem {
  const connectedIds = getConnectedSingerIds();
  const activeSession = loadStartingSingers(connectedIds);
  const storedProfiles = storage.getJson<MelodiqProfile[]>(STORAGE_KEYS.PROFILES, []);
  return {
    id: generateUUID(),
    song,
    addedAt: Date.now(),
    requester,
    requesterId,
    participants: withRequesterSinger(
      enrichQueueParticipants(activeSession, storedProfiles),
      requesterId,
      requester,
      connectedIds,
    ),
  };
}

/** Queue entries for a whole playlist; all start with the last singers. */
export function createPlaylistItems(songs: SongMeta[], requester?: string): QueueItem[] {
  const activeSession = loadStartingSingers(getConnectedSingerIds());
  const storedProfiles = storage.getJson<MelodiqProfile[]>(STORAGE_KEYS.PROFILES, []);
  const enrichedSession = enrichQueueParticipants(activeSession, storedProfiles);
  return songs.map((song) => ({
    id: generateUUID(),
    song,
    addedAt: Date.now(),
    requester,
    participants: enrichedSession,
  }));
}
