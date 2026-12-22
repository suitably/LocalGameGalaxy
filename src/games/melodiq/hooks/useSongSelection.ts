import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { type Song, type SongMeta } from '../db';
import { type MelodiqParticipant } from '../types';
import { resolveStartingParticipants } from '../logic/startingParticipants';
import { type TvRemoteCommand } from '../logic/tvCommands';
import { type MelodiqView } from './useMelodiqNavigation';
import { useQueueRequestSender } from './usePhoneQueueRoom';
import { useSongRequestFeedback } from './useSongRequestFeedback';
import { can } from '../logic/permissions';
import {
  outcomeOfPlay,
  resolveForcePlay,
  type SongRequestOutcome,
} from '../logic/songRequestOutcome';

interface UseSongSelectionArgs {
  isClient: boolean;
  clientRole: string | null | undefined;
  isTVConnected: boolean;
  selectedSong: Song | SongMeta | null;
  remoteSong: SongMeta | null;
  restoredSong: SongMeta | null;
  getSongById: (id: string) => Promise<Song | undefined>;
  addToQueue: (song: SongMeta, requester?: string, requesterId?: string) => void;
  setNowPlaying: (song: SongMeta | null) => void;
  playSongOnTV: (id: string, song: SongMeta) => Promise<void>;
  sendRemoteCommand: (command: TvRemoteCommand) => void;
  setFeedbackMessage: (msg: string | null) => void;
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

  useEffect(() => {
    isTVConnectedRef.current = a.isTVConnected;
  }, [a.isTVConnected]);

  useEffect(() => {
    selectedSongRef.current = a.selectedSong;
  }, [a.selectedSong]);

  useEffect(() => {
    remoteSongRef.current = a.remoteSong;
  }, [a.remoteSong]);

  const handlePlayingChange = useCallback((playing: boolean) => {
    isPlaybackPlayingRef.current = playing;
  }, []);

  const handleSelectSong = async (
    songMeta: SongMeta,
    forcePlay: boolean = false,
    participants?: MelodiqParticipant[],
    requester?: string,
    requesterId?: string,
  ): Promise<SongRequestOutcome | undefined> => {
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

      const actualForcePlay = resolveForcePlay(forcePlay, isPlayingActive);

      if (!actualForcePlay) {
        a.addToQueue(songMeta, requester, requesterId);
        a.setFeedbackMessage(t('melodiq.added_to_queue', { title: songMeta.title }));
        return outcomeOfPlay(false);
      }

      if (a.restoredSong) {
        a.setRestoredSong(null);
      }
      const isResumingRestored = a.restoredSong?.id === songMeta.id;
      if (
        !isResumingRestored &&
        (!selectedSongRef.current || selectedSongRef.current.id !== songMeta.id)
      ) {
        storage.remove(STORAGE_KEYS.MELODIQ_SAVED_TIME);
      }

      a.setSessionInstanceId((prev) => prev + 1);
      const singers = resolveStartingParticipants(participants, requesterId, requester);
      storage.setJson(STORAGE_KEYS.CURRENT_SONG_PARTICIPANTS, singers);

      if (isTVConnectedRef.current) {
        const fullSong = await a.getSongById(songMeta.id);
        if (fullSong) {
          // Waits for a local song's files, so the session cannot start without the TV
          await a.playSongOnTV(songMeta.id, fullSong);
          a.setRemoteSong(songMeta);
          a.setSelectedSong(fullSong);
          a.setNowPlaying(songMeta);
          a.setActiveParticipants(singers);
        } else if (songMeta.isDownloading) {
          a.sendRemoteCommand({
            command: 'WAIT_FOR_DOWNLOAD',
            value: { title: songMeta.title, artist: songMeta.artist },
          });
          a.setRemoteSong(songMeta);
          a.setSelectedSong(songMeta);
          a.setNowPlaying(songMeta);
          a.setActiveParticipants(singers);
          a.setCurrentView('DownloadWait');
        } else {
          // Not in the DB and not downloading: the TV plays it from the song's own media URLs
          // (e.g. companion server); there is no host session, so no singers are set
          await a.playSongOnTV(songMeta.id, songMeta);
          a.setRemoteSong(songMeta);
          a.setNowPlaying(songMeta);
        }
        return outcomeOfPlay(true);
      } else {
        const fullSong = await a.getSongById(songMeta.id);
        if (fullSong) {
          a.setSelectedSong(fullSong);
          if (actualForcePlay) {
            a.setCurrentView('Session');
          }
          a.setNowPlaying(songMeta);
          a.setActiveParticipants(singers);
        } else if (songMeta.isDownloading) {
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
      return undefined;
    }
  };

  return { handleSelectSong, handlePlayingChange };
}
