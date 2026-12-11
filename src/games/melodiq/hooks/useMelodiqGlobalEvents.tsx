import { useEffect, useRef } from 'react';
import { handleHostApiRequest } from './handleHostApiRequest';
import { type Song, type SongMeta } from '../db';
import { type TVEvent } from './useTVMode';
import type { WebRTCMicManager } from '../audio/WebRTCMicManager';
import type { ActivePlayer, MelodiqParticipant } from '../types';
import type { RemoteSongSelection } from '../logic/queueRoom';
import type { QueueItem } from './useQueue';
import type { MelodiqView } from './useMelodiqNavigation';
import { useHelperConfigBroadcast } from './useHelperConfigBroadcast';
import { useTvHandover } from './useTvHandover';
import { useClientSessionSync } from './useClientSessionSync';
import { useHostPhoneJoin } from './useHostPhoneJoin';
import { useHostRemoteCommands } from './useHostRemoteCommands';
import { createLogger } from '../../../lib/logger';

const log = createLogger('MelodiqGlobalEvents');

interface UseMelodiqGlobalEventsProps {
  lastEvent: TVEvent | null;
  popNext: () => QueueItem | null;
  playSongOnTV: (id: string, song: SongMeta, currentTime?: number) => Promise<void>;
  setRemoteSong: (song: SongMeta | null) => void;
  setFeedbackMessage: (msg: string | null) => void;
  handleSelectSong: (
    song: SongMeta,
    forcePlay?: boolean,
    participants?: MelodiqParticipant[],
    requester?: string,
    requesterId?: string,
  ) => void;
  manager: WebRTCMicManager | null;
  isTVConnected: boolean;
  currentView: string;
  isClient: boolean;
  getSongById: (id: string) => Promise<Song | undefined>;
  setSelectedSong: (song: Song | null) => void;
  setCurrentView: (view: MelodiqView) => void;
  selectedSong: Song | null;
  remoteSong: SongMeta | null;
  songs: SongMeta[];
  activeParticipants?: MelodiqParticipant[] | null;
  setActiveParticipants: (p: MelodiqParticipant[] | null) => void;
}

export const useMelodiqGlobalEvents = ({
  lastEvent,
  popNext,
  playSongOnTV,
  setRemoteSong,
  setFeedbackMessage,
  handleSelectSong,
  manager,
  isTVConnected,
  currentView,
  isClient,
  getSongById,
  setSelectedSong,
  setCurrentView,
  selectedSong,
  remoteSong,
  songs,
  activeParticipants,
  setActiveParticipants,
}: UseMelodiqGlobalEventsProps) => {
  const handleSelectSongRef = useRef(handleSelectSong);
  useEffect(() => {
    handleSelectSongRef.current = handleSelectSong;
  }, [handleSelectSong]);

  const songsRef = useRef(songs);
  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);

  const getSongByIdRef = useRef(getSongById);
  useEffect(() => {
    getSongByIdRef.current = getSongById;
  }, [getSongById]);

  const switchLocalSongToTv = useTvHandover({
    isTVConnected,
    selectedSong,
    remoteSong,
    currentView,
    playSongOnTV,
    setRemoteSong,
    setCurrentView,
  });

  const processedEventRef = useRef<number | null>(null);

  // 1. Handle TV Events & Auto-Play Next
  useEffect(() => {
    if (!lastEvent || lastEvent.timestamp === processedEventRef.current) return;

    if (lastEvent.type === 'PLAYBACK_STARTED') {
      processedEventRef.current = lastEvent.timestamp;
      setFeedbackMessage(`TV Playback started: ${(lastEvent.payload as { title: string }).title}`);
    } else if (lastEvent.type === 'SONG_ENDED') {
      processedEventRef.current = lastEvent.timestamp;
      setRemoteSong(null);
      const nextItem = popNext();
      if (nextItem) {
        log.debug('TV song ended, playing next from queue:', nextItem.song.title);
        handleSelectSongRef.current(nextItem.song, true, nextItem.participants);
      }
    } else if (lastEvent.type === 'TV_READY') {
      processedEventRef.current = lastEvent.timestamp;
      log.debug('TV_READY received, switching a local song to TV if one plays');
      switchLocalSongToTv();
    }
  }, [lastEvent, popNext, setRemoteSong, setFeedbackMessage, switchLocalSongToTv]);

  // 2. Listen for Playlist Trigger (when playPlaylistNow is called)
  useEffect(() => {
    const handlePlaylistTrigger = (e: Event) => {
      const songToPlay = (e as CustomEvent<SongMeta | null>).detail;
      if (songToPlay) {
        handleSelectSongRef.current(songToPlay, true);
      }
    };
    window.addEventListener('melodiq_play_playlist_trigger', handlePlaylistTrigger);
    return () => window.removeEventListener('melodiq_play_playlist_trigger', handlePlaylistTrigger);
  }, []);

  // 3. Listen for Remote Select Song
  useEffect(() => {
    const handleRemoteSelect = (e: Event) => {
      const { songId, forcePlay, requester, requesterId } = (e as CustomEvent<RemoteSongSelection>)
        .detail;
      const song = songs.find((s) => s.id === songId);
      if (song) {
        handleSelectSongRef.current(song, forcePlay, undefined, requester, requesterId);
      }
    };
    window.addEventListener('melodiq_remote_select_song', handleRemoteSelect);
    return () => window.removeEventListener('melodiq_remote_select_song', handleRemoteSelect);
  }, [songs]);

  // 4. Host API requests (remote.command now runs over room events, see useHostRemoteCommands)
  useEffect(() => {
    if (!manager) return;

    const handleApiRequest = async (peerId: string, data: { type?: string }) => {
      if (data.type === 'api_request') {
        handleHostApiRequest({
          manager,
          peerId,
          data,
          songs: songsRef.current,
          getSongById: getSongByIdRef.current,
        });
      }
    };

    manager.on('message', handleApiRequest);
    return () => {
      manager.off('message', handleApiRequest);
    };
  }, [manager]);

  useHostRemoteCommands({ enabled: !!manager && !isClient });
  // FIXME(#847): MelodiqParticipant.profileId is optional, ActivePlayer.profileId is required
  useHostPhoneJoin({
    manager,
    isClient,
    activeParticipants: activeParticipants as ActivePlayer[] | null | undefined,
    setActiveParticipants,
  });

  useClientSessionSync({
    isClient,
    songs,
    selectedSong,
    getSongById,
    setSelectedSong,
    setCurrentView,
    setActiveParticipants,
  });

  useHelperConfigBroadcast(manager, isClient);

  useEffect(() => {
    if (!isClient && manager) {
      manager.broadcast({
        type: 'session_sync',
        activeSong: selectedSong
          ? { id: selectedSong.id, title: selectedSong.title, artist: selectedSong.artist }
          : null,
        participants: activeParticipants,
      });
    }
  }, [isClient, selectedSong, activeParticipants, manager]);
};
