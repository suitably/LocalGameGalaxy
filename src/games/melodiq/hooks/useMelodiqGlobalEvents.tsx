import { useEffect, useRef } from 'react';
import { handleHostApiRequest } from './handleHostApiRequest';
import { type Song, type SongMeta } from '../db';
import type { SongRequestOutcome } from '../logic/songRequestOutcome';
import { type TVEvent } from './useTVMode';
import type { WebRTCMicManager } from '../audio/WebRTCMicManager';
import type { ActivePlayer, MelodiqParticipant } from '../types';
import { registerPlayPlaylistSong, registerRemoteSelectSong } from '../logic/playbackActions';
import type { MelodiqView } from './useMelodiqNavigation';
import { useHelperConfigBroadcast } from './useHelperConfigBroadcast';
import { useTvHandover } from './useTvHandover';
import { useClientSessionSync } from './useClientSessionSync';
import { useHostPhoneJoin } from './useHostPhoneJoin';
import { useHostRemoteCommands } from './useHostRemoteCommands';
import { decideTvSongEnd } from '../logic/tvSongEnd';
import { loadSettings } from './settingsStorage';
import { createLogger } from '../../../lib/logger';

const log = createLogger('MelodiqGlobalEvents');

interface UseMelodiqGlobalEventsProps {
  lastEvent: TVEvent | null;
  /** Starts the next queue entry after a TV song ended, or resets the playing state. */
  advanceAfterTvSong: () => void;
  playSongOnTV: (id: string, song: SongMeta, currentTime?: number) => Promise<void>;
  setRemoteSong: (song: SongMeta | null) => void;
  setFeedbackMessage: (msg: string | null) => void;
  handleSelectSong: (
    song: SongMeta,
    forcePlay?: boolean,
    participants?: MelodiqParticipant[],
    requester?: string,
    requesterId?: string,
  ) => Promise<SongRequestOutcome | undefined> | void;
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
  advanceAfterTvSong,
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
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isTVConnectedRef = useRef(isTVConnected);
  const selectedSongRef = useRef(selectedSong);
  const remoteSongRef = useRef(remoteSong);
  const activeParticipantsRef = useRef(activeParticipants);
  const advanceRef = useRef(advanceAfterTvSong);
  useEffect(() => {
    isTVConnectedRef.current = isTVConnected;
    selectedSongRef.current = selectedSong;
    remoteSongRef.current = remoteSong;
    activeParticipantsRef.current = activeParticipants;
    advanceRef.current = advanceAfterTvSong;
  }, [isTVConnected, selectedSong, remoteSong, activeParticipants, advanceAfterTvSong]);
  useEffect(() => () => clearTimeout(advanceTimerRef.current), []);

  // 1. Handle TV Events & Auto-Play Next
  useEffect(() => {
    if (!lastEvent || lastEvent.timestamp === processedEventRef.current) return;

    if (lastEvent.type === 'PLAYBACK_STARTED') {
      processedEventRef.current = lastEvent.timestamp;
      setFeedbackMessage(`TV Playback started: ${(lastEvent.payload as { title: string }).title}`);
    } else if (lastEvent.type === 'SONG_ENDED') {
      processedEventRef.current = lastEvent.timestamp;
      const settings = loadSettings();
      const action = decideTvSongEnd({
        isTVConnected: isTVConnectedRef.current,
        hasHostSession: Boolean(selectedSongRef.current),
        hasSingers: (activeParticipantsRef.current?.length ?? 0) > 0,
        noPlayersDelay: settings.autoplayNoPlayersDelay,
        withPlayersDelay: settings.autoplayWithPlayersDelay,
      });
      if (action.kind === 'advance') {
        const endedSong = remoteSongRef.current;
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = setTimeout(() => {
          // The host took over (next, new song, TV gone) in the meantime
          if (selectedSongRef.current || remoteSongRef.current !== endedSong) return;
          advanceRef.current();
        }, action.delaySeconds * 1000);
      }
    } else if (lastEvent.type === 'TV_READY') {
      processedEventRef.current = lastEvent.timestamp;
      log.debug('TV_READY received, switching a local song to TV if one plays');
      switchLocalSongToTv();
    }
  }, [lastEvent, setRemoteSong, setFeedbackMessage, switchLocalSongToTv]);

  // 2. Listen for Playlist Trigger (when playPlaylistNow is called)
  useEffect(() => {
    return registerPlayPlaylistSong((songToPlay) => {
      handleSelectSongRef.current(songToPlay, true);
    });
  }, []);

  // 3. Listen for Remote Select Song
  useEffect(() => {
    return registerRemoteSelectSong(
      async ({ songId, forcePlay, requester, requesterId, onOutcome }) => {
        const song = songs.find((s) => s.id === songId);
        if (!song) return onOutcome?.({ status: 'rejected', reason: 'song_not_found' });
        const outcome = await handleSelectSongRef.current(
          song,
          forcePlay,
          undefined,
          requester,
          requesterId,
        );
        if (outcome) onOutcome?.(outcome);
      },
    );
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
