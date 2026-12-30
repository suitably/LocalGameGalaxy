import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import type { Notify } from '../../../hooks/notifyContextCore';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { type Song, type SongMeta } from '../db';
import { type MelodiqParticipant } from '../types';
import { resolveStartingParticipants } from '../logic/startingParticipants';
import { type TvRemoteCommand } from '../logic/tvCommands';
import { type MelodiqView } from './useMelodiqNavigation';
import { useQueueRequestSender } from './usePhoneQueueRoom';
import { useSongRequestFeedback } from './useSongRequestFeedback';
import { can } from '../logic/permissions';
import { isOnThisDevice } from '../logic/localSongMeta';
import type { QueueItem } from './queueContext';
import { markSongStarting } from './startingSongStore';
import {
  outcomeOfPlay,
  resolveForcePlay,
  type SongRequestOutcome,
} from '../logic/songRequestOutcome';

/** `queueItem`: the entry taken off the queue for this start; it goes back when the start fails. */
export type SelectSong = (
  songMeta: SongMeta,
  forcePlay?: boolean,
  participants?: MelodiqParticipant[],
  requester?: string,
  requesterId?: string,
  queueItem?: QueueItem,
) => Promise<SongRequestOutcome | undefined>;

interface UseSongSelectionArgs {
  isClient: boolean;
  clientRole: string | null | undefined;
  isTVConnected: boolean;
  selectedSong: Song | SongMeta | null;
  remoteSong: SongMeta | null;
  restoredSong: SongMeta | null;
  getSongById: (id: string) => Promise<Song | undefined>;
  addToQueue: (song: SongMeta, requester?: string, requesterId?: string) => void;
  takeFromQueue: (itemId: string) => QueueItem | null;
  returnToQueue: (item: QueueItem) => void;
  setNowPlaying: (song: SongMeta | null) => void;
  /** Resolves false when the TV did not get the song because of a newer one. */
  playSongOnTV: (
    id: string,
    song: SongMeta,
    currentTime?: number,
    isWanted?: () => boolean,
  ) => Promise<boolean>;
  sendRemoteCommand: (command: TvRemoteCommand) => void;
  setFeedbackMessage: Notify;
  setRestoredSong: (song: SongMeta | null) => void;
  setSessionInstanceId: Dispatch<SetStateAction<number>>;
  setSelectedSong: (song: Song | SongMeta | null) => void;
  setRemoteSong: (song: SongMeta | null) => void;
  setActiveParticipants: (p: MelodiqParticipant[] | null) => void;
  setCurrentView: (view: MelodiqView) => void;
}

/**
 * Song selection flow: clients forward the request to the host, the host either queues the
 * song or starts it locally / on the TV. Also tracks whether playback is currently running.
 * Starting a song takes time (its details, its files for the TV); a song picked meanwhile wins,
 * and the older start ends without touching the host or the TV (#1301). Meanwhile the song is marked
 * in `startingSongStore`; a start that fails says so and offers another try (#2209), and a queue
 * entry is the head of the queue again (#2257).
 */
export function useSongSelection(a: UseSongSelectionArgs) {
  const { t } = useTranslation();
  const sendQueueRequest = useQueueRequestSender();
  const trackRequest = useSongRequestFeedback(a.setFeedbackMessage);
  const isPlaybackPlayingRef = useRef<boolean>(false);
  const selectedSongRef = useRef<Song | SongMeta | null>(a.selectedSong);
  const remoteSongRef = useRef<SongMeta | null>(a.remoteSong);
  // The memoized song list keeps an old selectSong, which must still see a TV that joined later
  const isTVConnectedRef = useRef(a.isTVConnected);
  /** The newest start that is not through yet; null when none is. */
  const startingRef = useRef<symbol | null>(null);

  useEffect(() => {
    isTVConnectedRef.current = a.isTVConnected;
  }, [a.isTVConnected]);

  useEffect(() => {
    selectedSongRef.current = a.selectedSong;
  }, [a.selectedSong]);

  useEffect(() => {
    remoteSongRef.current = a.remoteSong;
  }, [a.remoteSong]);

  const restoredSongRef = useRef(a.restoredSong);
  useEffect(() => {
    restoredSongRef.current = a.restoredSong;
  }, [a.restoredSong]);
  /** The restored song that made way for the start under way, for when that fails. */
  const replacedRestoredRef = useRef<SongMeta | null>(null);

  /** The latest `handleSelectSong`, for a retry long after the render of the first try. */
  const selectRef = useRef<SelectSong | null>(null);

  /** False once the host left Melodiq: a start that fails after that is no news. */
  const isMountedRef = useRef(false);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handlePlayingChange = useCallback((playing: boolean) => {
    isPlaybackPlayingRef.current = playing;
  }, []);

  /** A picked song is on its way to the host session or the TV. */
  const isStartingSong = useCallback(() => startingRef.current !== null, []);

  /** The song's details; undefined when there are none. Rejects when its server did not send them. */
  const loadDetails = async (song: SongMeta): Promise<Song | undefined> => {
    try {
      return await a.getSongById(song.id);
    } catch (e) {
      // A download has none yet, and no server can say more about a file of this device
      if (song.isDownloading || isOnThisDevice(song)) return undefined;
      throw e;
    }
  };

  /** The start is through: a new session, also for the same song. Until then the old one stays. */
  const openNewSession = () => a.setSessionInstanceId((prev) => prev + 1);

  /** "Try again" of a failed start; the toast may be older than the last render. */
  const retry = (...[song, force, participants, requester, id, entry]: Parameters<SelectSong>) => {
    // The toast outlives the screen
    if (!isMountedRef.current) return;
    if (!entry) {
      void selectRef.current?.(song, force, participants, requester, id);
      return;
    }
    // Not in the queue any more: it was started or removed since
    const item = a.takeFromQueue(entry.id);
    if (item) void selectRef.current?.(item.song, true, item.participants, requester, id, item);
  };

  const handleSelectSong: SelectSong = async (
    songMeta,
    forcePlay = false,
    participants,
    requester,
    requesterId,
    queueItem,
  ) => {
    const start = Symbol(songMeta.id);
    const isNewest = () => startingRef.current === start;
    let unmark = () => {};
    try {
      if (a.isClient) {
        if (!can(a.clientRole ?? undefined, 'request_song')) {
          a.setFeedbackMessage(t('melodiq.guest_cannot_select'));
          return;
        }

        const isHostPlaying = isPlaybackPlayingRef.current;
        const canForce = can(a.clientRole ?? undefined, 'force_play');
        const willForcePlay = canForce && (forcePlay || !isHostPlaying);

        // The host decides and answers (`queue.select_result`); the text shows when it arrives
        const sent = sendQueueRequest({
          type: 'queue.select_song',
          songId: songMeta.id,
          forcePlay: willForcePlay,
        });
        if (sent) trackRequest(songMeta);
        else a.setFeedbackMessage(t('melodiq.not_connected_to_host'));
        return;
      }

      const isPlayingActive =
        (Boolean(selectedSongRef.current) || Boolean(remoteSongRef.current)) &&
        isPlaybackPlayingRef.current;

      // A phone's request waits behind a song that is still starting; a pick on the host replaces it
      const isBusy = isPlayingActive || (requesterId !== undefined && isStartingSong());
      const actualForcePlay = resolveForcePlay(forcePlay, isBusy);

      if (!actualForcePlay) {
        a.addToQueue(songMeta, requester, requesterId);
        a.setFeedbackMessage(t('melodiq.added_to_queue', { title: songMeta.title }));
        return outcomeOfPlay(false);
      }

      // A pick that replaces a start under way takes over what that one replaced
      const restored =
        restoredSongRef.current ?? (isStartingSong() ? replacedRestoredRef.current : null);
      replacedRestoredRef.current = restored;
      startingRef.current = start;
      unmark = markSongStarting(songMeta);
      if (restored) {
        a.setRestoredSong(null);
      }
      const isResumingRestored = restored?.id === songMeta.id;
      if (
        !isResumingRestored &&
        (!selectedSongRef.current || selectedSongRef.current.id !== songMeta.id)
      ) {
        storage.remove(STORAGE_KEYS.MELODIQ_SAVED_TIME);
      }

      const singers = resolveStartingParticipants(participants, requesterId, requester);
      storage.setJson(STORAGE_KEYS.CURRENT_SONG_PARTICIPANTS, singers);

      if (isTVConnectedRef.current) {
        const fullSong = await loadDetails(songMeta);
        if (!isNewest()) return undefined;
        if (fullSong) {
          // Waits for a local song's files, so the session cannot start without the TV
          const isOnTv = await a.playSongOnTV(songMeta.id, fullSong, undefined, isNewest);
          if (!isOnTv || !isNewest()) return undefined;
          a.setRemoteSong(songMeta);
          openNewSession();
          a.setSelectedSong(fullSong);
          a.setNowPlaying(songMeta);
          a.setActiveParticipants(singers);
        } else if (songMeta.isDownloading) {
          a.sendRemoteCommand({
            command: 'WAIT_FOR_DOWNLOAD',
            value: { title: songMeta.title, artist: songMeta.artist },
          });
          a.setRemoteSong(songMeta);
          openNewSession();
          a.setSelectedSong(songMeta);
          a.setNowPlaying(songMeta);
          a.setActiveParticipants(singers);
          a.setCurrentView('DownloadWait');
        } else {
          // Not in the DB and not downloading: the TV plays it from the song's own media URLs
          // (e.g. companion server); there is no host session, so no singers are set
          const isOnTv = await a.playSongOnTV(songMeta.id, songMeta, undefined, isNewest);
          if (!isOnTv || !isNewest()) return undefined;
          openNewSession();
          a.setRemoteSong(songMeta);
          a.setNowPlaying(songMeta);
        }
        return outcomeOfPlay(true);
      } else {
        const fullSong = await loadDetails(songMeta);
        if (!isNewest()) return undefined;
        if (fullSong) {
          openNewSession();
          a.setSelectedSong(fullSong);
          if (actualForcePlay) {
            a.setCurrentView('Session');
          }
          a.setNowPlaying(songMeta);
          a.setActiveParticipants(singers);
        } else if (songMeta.isDownloading) {
          openNewSession();
          a.setSelectedSong(songMeta);
          a.setNowPlaying(songMeta);
          a.setActiveParticipants(singers);
          a.setCurrentView('DownloadWait');
        } else {
          a.setFeedbackMessage(t('melodiq.song_not_found', { title: songMeta.title }));
          return { status: 'rejected', reason: 'song_not_found' };
        }
      }
      return outcomeOfPlay(true);
    } catch (e) {
      console.error('Failed to load song', e);
      if (queueItem && isNewest()) a.returnToQueue(queueItem);
      if (isNewest() && isMountedRef.current) {
        // The mini player offers it again, as before the tap
        if (replacedRestoredRef.current) a.setRestoredSong(replacedRestoredRef.current);
        a.setFeedbackMessage(t('melodiq.song_load_failed', { title: songMeta.title }), 'error', {
          label: t('melodiq.song_load_retry'),
          onClick: () =>
            retry(songMeta, forcePlay, participants, requester, requesterId, queueItem),
        });
      }
      return undefined;
    } finally {
      unmark();
      if (isNewest()) startingRef.current = null;
    }
  };

  useEffect(() => {
    selectRef.current = handleSelectSong;
  });

  return { handleSelectSong, handlePlayingChange, isStartingSong };
}
