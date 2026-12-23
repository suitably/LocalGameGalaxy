import { useCallback, useEffect, useMemo, useState } from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import {
  moveParticipant,
  toggleParticipant,
  type ToggleParticipantProfile,
} from '../logic/queueParticipantUtils';
import {
  CURRENT_SONG,
  queuedSong,
  reorderRequest,
  toggleRequest,
  type SongTarget,
} from '../logic/songParticipants';
import { applyPendingToggles, prunePending } from '../logic/singerTarget';
import { type MelodiqParticipant } from '../types';
import { useWebRTC } from '../audio/webRTCContextCore';
import {
  buildSelectableProfiles,
  isParticipating,
  type ParticipantProfile,
} from '../components/queueParticipantTypes';
import { loadStartingSingers, nextLastSingers, writeLastSingers } from '../logic/lastSingers';
import { enrichQueueParticipants } from '../logic/queueParticipantUtils';
import { setConnectedSingerIds } from '../logic/connectedSingerIds';
import { useCurrentParticipantsRoom } from './useCurrentParticipantsRoom';
import {
  addPendingSinger,
  replacePendingSingers,
  songTargetKey,
  usePendingSingers,
} from './singerPendingStore';
import { useQueue } from './queueContext';
import { useIsPhoneClient } from './useIsPhoneClient';
import { createActiveSingersList } from './activeSingersList';
import { isProfileEntry, isSingerEntry, readList } from '../logic/persistedState';

/** A song without its own list starts with the last singers. */
const defaultSingers = (): MelodiqParticipant[] =>
  enrichQueueParticipants(
    loadStartingSingers(),
    readList(STORAGE_KEYS.PROFILES, isProfileEntry) ?? [],
  );

/** What the singer dialog and the queue drawer need to show and change a song's singers. */
export interface SongParticipantsApi {
  /** Singers of the playing song or of a queue entry; undefined when the entry is gone. */
  participantsOf: (target: SongTarget) => MelodiqParticipant[] | undefined;
  toggleSongParticipant: (
    target: SongTarget,
    deviceId: string,
    profile?: ToggleParticipantProfile,
  ) => void;
  reorderSongParticipant: (target: SongTarget, startIndex: number, endIndex: number) => void;
  /** Who can be added as a singer (bot excluded); on phones the host's list. */
  selectableProfiles: ParticipantProfile[];
}

/**
 * The singers of every song, changed the same way whether the song is playing or queued. The
 * playing song's list is kept here (persisted for page reloads), a queue entry's list in
 * `useQueue`. The host owns both; a phone shows the host's lists and sends each change to the
 * host as a `participants.*` request and shows its own toggles at once (`singerPendingStore`)
 * until the host confirms them or the 3 s timeout reverts a denied one.
 */
export function useSongParticipants() {
  const isClient = useIsPhoneClient();
  const { queue, toggleQueueParticipant, reorderQueueParticipant } = useQueue();
  const [activeParticipants, publishActive] = useState<MelodiqParticipant[] | null>(() =>
    readList(STORAGE_KEYS.CURRENT_SONG_PARTICIPANTS, isSingerEntry),
  );

  // Ref written synchronously, so a toggle right after a handed-out write sees the new list.
  const [{ set: setActiveParticipants, update: updateCurrent }] = useState(() =>
    createActiveSingersList(
      activeParticipants,
      publishActive,
      (next) => storage.setJson(STORAGE_KEYS.CURRENT_SONG_PARTICIPANTS, next),
      defaultSingers,
    ),
  );

  const toggleOnHost = useCallback(
    (target: SongTarget, deviceId: string, profile?: ToggleParticipantProfile) =>
      target.kind === 'queue'
        ? toggleQueueParticipant(target.itemId, deviceId, profile ?? {})
        : updateCurrent((list) => toggleParticipant(list, deviceId, profile)),
    [toggleQueueParticipant, updateCurrent],
  );

  const reorderOnHost = useCallback(
    (target: SongTarget, startIndex: number, endIndex: number) =>
      target.kind === 'queue'
        ? reorderQueueParticipant(target.itemId, startIndex, endIndex)
        : updateCurrent((list) => moveParticipant(list, startIndex, endIndex)),
    [reorderQueueParticipant, updateCurrent],
  );

  const hostParticipants = useMemo(
    () => activeParticipants ?? defaultSingers(),
    [activeParticipants],
  );

  // The playing song's list on the host is what the next entries start with
  useEffect(() => {
    if (!isClient && activeParticipants) writeLastSingers(nextLastSingers(activeParticipants));
  }, [isClient, activeParticipants]);

  // Re-read when phones come or go and when the list changes (profiles have no change event)
  const { activePeers } = useWebRTC();
  useEffect(() => {
    if (isClient) return;
    setConnectedSingerIds(
      new Set(
        activePeers.flatMap((peer) =>
          [peer.deviceId, peer.peerId].filter((id): id is string => !!id),
        ),
      ),
    );
  }, [isClient, activePeers]);
  const hostSelectable = useMemo(
    () =>
      isClient
        ? []
        : buildSelectableProfiles(
            readList(STORAGE_KEYS.PROFILES, isProfileEntry) ?? [],
            activePeers,
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hostParticipants triggers a re-read
    [isClient, activePeers, hostParticipants],
  );

  const room = useCurrentParticipantsRoom(isClient, {
    participants: hostParticipants,
    selectable: hostSelectable,
    queue,
    toggle: toggleOnHost,
    reorder: reorderOnHost,
  });
  const { sendRequest } = room;
  const currentDisplayParticipants = isClient ? room.participants : hostParticipants;

  const hostListOf = useCallback(
    (target: SongTarget): MelodiqParticipant[] | undefined => {
      if (target.kind === 'current') return currentDisplayParticipants;
      const item = queue.find((entry) => entry.id === target.itemId);
      return item ? (item.participants ?? []) : undefined;
    },
    [currentDisplayParticipants, queue],
  );

  // Phones: own toggles not yet confirmed by the host, per song
  const pending = usePendingSingers();
  useEffect(() => {
    const targets: SongTarget[] = [CURRENT_SONG, ...queue.map((entry) => queuedSong(entry.id))];
    targets.forEach((target) => {
      const key = songTargetKey(target);
      const mine = pending[key];
      const host = hostListOf(target);
      if (!mine || !host) return;
      const kept = prunePending(host, mine, Date.now());
      if (kept !== mine) replacePendingSingers(key, kept);
    });
  }, [hostListOf, queue, pending]);

  const participantsOf = useCallback<SongParticipantsApi['participantsOf']>(
    (target) => {
      const host = hostListOf(target);
      const mine = pending[songTargetKey(target)];
      return host && mine ? applyPendingToggles(host, mine) : host;
    },
    [hostListOf, pending],
  );

  const toggleSongParticipant = useCallback<SongParticipantsApi['toggleSongParticipant']>(
    (target, deviceId, profile) => {
      if (!isClient) return toggleOnHost(target, deviceId, profile);
      addPendingSinger(songTargetKey(target), {
        id: deviceId,
        peerId: profile?.peerId,
        wantIn: !isParticipating(participantsOf(target) ?? [], {
          id: deviceId,
          name: '',
          peerId: profile?.peerId,
        }),
        profile,
        at: Date.now(),
      });
      sendRequest(toggleRequest(target, deviceId, profile));
    },
    [isClient, toggleOnHost, sendRequest, participantsOf],
  );

  const reorderSongParticipant = useCallback<SongParticipantsApi['reorderSongParticipant']>(
    (target, startIndex, endIndex) => {
      if (!isClient) return reorderOnHost(target, startIndex, endIndex);
      sendRequest(reorderRequest(target, startIndex, endIndex));
    },
    [isClient, reorderOnHost, sendRequest],
  );

  const songParticipants = useMemo<SongParticipantsApi>(
    () => ({
      participantsOf,
      toggleSongParticipant,
      reorderSongParticipant,
      selectableProfiles: isClient ? room.selectable : hostSelectable,
    }),
    [
      isClient,
      participantsOf,
      toggleSongParticipant,
      reorderSongParticipant,
      room.selectable,
      hostSelectable,
    ],
  );

  return {
    activeParticipants,
    setActiveParticipants,
    /** Host: changes the playing song's singers and stores them. */
    updateActiveParticipants: updateCurrent,
    currentDisplayParticipants,
    songParticipants,
  };
}
