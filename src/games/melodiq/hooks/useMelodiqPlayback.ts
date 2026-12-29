import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { type Song, type SongMeta } from '../db';
import type { QueueItem } from './queueContext';
import { useSingerSetup } from './useSingerSetup';
import { useSongParticipants } from './useSongParticipants';
import { useDownloadSync } from './useDownloadSync';
import { useFailedDownloads } from './useFailedDownloads';
import { advanceQueue } from './miniPlayerNext';
import { useSongSelection } from './useSongSelection';
import { useMelodiqGlobalEvents } from './useMelodiqGlobalEvents';
import type { FailedDownload } from '../logic/downloadPlaceholders';
import { readSavedPlaybackTime, type RestoredSong } from '../logic/savedPlayback';

type SelectionArgs = Parameters<typeof useSongSelection>[0];
type GlobalEventsArgs = Parameters<typeof useMelodiqGlobalEvents>[0];
type DownloadSyncArgs = Parameters<typeof useDownloadSync>[0];

interface UseMelodiqPlaybackArgs
  extends
    Pick<
      SelectionArgs,
      | 'isClient'
      | 'clientRole'
      | 'isTVConnected'
      | 'getSongById'
      | 'addToQueue'
      | 'takeFromQueue'
      | 'returnToQueue'
      | 'setNowPlaying'
      | 'playSongOnTV'
      | 'sendRemoteCommand'
      | 'setFeedbackMessage'
      | 'setCurrentView'
    >,
    Pick<DownloadSyncArgs, 'jobs' | 'queue' | 'refreshSongs' | 'replaceItem'> {
  nowPlaying: SongMeta | null;
  songs: SongMeta[];
  lastEvent: GlobalEventsArgs['lastEvent'];
  manager: GlobalEventsArgs['manager'];
  currentView: string;
  popNext: () => QueueItem | null;
  /** Downloads a song of the online search again and queues it. */
  retryDownload: Parameters<typeof useFailedDownloads>[0];
}

/**
 * Playback session state of the Melodiq host / client: selected (local) and remote song,
 * restored song after a reload, session participants, song selection and download-wait handling.
 */
export function useMelodiqPlayback(a: UseMelodiqPlaybackArgs) {
  const [remoteSong, setRemoteSong] = useState<SongMeta | null>(null);
  const [selectedSong, setSelectedSong] = useState<Song | SongMeta | null>(null);
  const [restoredSong, setRestoredSong] = useState<RestoredSong | null>(() => {
    if (!a.nowPlaying) return null;
    const time = readSavedPlaybackTime(a.nowPlaying.id);
    return time === null ? a.nowPlaying : { ...a.nowPlaying, currentTime: time };
  });
  const [sessionInstanceId, setSessionInstanceId] = useState<number>(0);
  const participants = useSongParticipants();
  const { setActiveParticipants } = participants;
  const { setCurrentView, setNowPlaying, playSongOnTV, isTVConnected } = a;

  const singerSetup = useSingerSetup({
    currentView: a.currentView,
    hasSong: selectedSong !== null,
    setCurrentView,
    updateActiveParticipants: participants.updateActiveParticipants,
  });

  const { handleSelectSong, handlePlayingChange, isStartingSong } = useSongSelection({
    ...a,
    selectedSong,
    remoteSong,
    restoredSong,
    setRestoredSong,
    setSessionInstanceId,
    setSelectedSong,
    setRemoteSong,
    setActiveParticipants,
  });

  const handleCurrentSongDownloaded = useCallback(
    (realSong: Song) => {
      // The user picked another song that is still starting: it replaces the awaited download
      if (isStartingSong()) return;
      setSelectedSong(realSong);
      setNowPlaying(realSong);
      if (isTVConnected) {
        playSongOnTV(realSong.id, realSong);
        setRemoteSong(realSong);
      }
      setCurrentView('Session');
    },
    [isTVConnected, playSongOnTV, setNowPlaying, setCurrentView, isStartingSong],
  );

  const handleExitSession = () => {
    setSelectedSong(null);
    setActiveParticipants(null);
    storage.remove(STORAGE_KEYS.CURRENT_SONG_PARTICIPANTS);
    setCurrentView('Home');
  };

  const dropFailedDownloads = useFailedDownloads(a.retryDownload);
  const handleDownloadsFailed = (failures: FailedDownload[]) => {
    dropFailedDownloads(failures);
    const awaited = selectedSong as SongMeta | null;
    if (!awaited?.isDownloading || !failures.some((f) => f.song.jobId === awaited.jobId)) return;
    if (isStartingSong()) {
      // The user picked another song that is still starting: it follows, not the queue
      setSelectedSong(null);
      setRemoteSong(null);
      setNowPlaying(null);
      setCurrentView('Home');
      return;
    }
    // Leave the wait screen first: a next entry that cannot start must not bring it back
    handleExitSession();
    advanceQueue(
      {
        queue: a.queue,
        popNext: a.popNext,
        onSelectSong: handleSelectSong,
        setNowPlaying,
        setRemoteSong,
        isTVConnected,
        sendRemoteCommand: a.sendRemoteCommand,
      },
      { clearRemoteSong: true, stopTv: true },
    );
  };

  useDownloadSync({
    isClient: a.isClient,
    jobs: a.jobs,
    queue: a.queue,
    refreshSongs: a.refreshSongs,
    replaceItem: a.replaceItem,
    selectedSong,
    onCurrentSongDownloaded: handleCurrentSongDownloaded,
    onDownloadsFailed: handleDownloadsFailed,
  });

  const { t } = useTranslation();
  const { addToQueue, popNext, setFeedbackMessage } = a;
  const handleSkipAndRequeue = useCallback(() => {
    if (selectedSong && (selectedSong as SongMeta).isDownloading) {
      addToQueue(selectedSong, 'System');
      setFeedbackMessage(t('melodiq.download_wait.requeued', { title: selectedSong.title }));

      // The requeued song is the head itself: no download wait, or it would never leave
      advanceQueue(
        {
          queue: a.queue,
          popNext,
          onSelectSong: handleSelectSong,
          setNowPlaying,
          setRemoteSong,
          isTVConnected,
          onExitSession: () => {
            setSelectedSong(null);
            setCurrentView('Home');
          },
        },
        {},
      );
    }
  }, [
    selectedSong,
    addToQueue,
    popNext,
    setNowPlaying,
    handleSelectSong,
    setCurrentView,
    setFeedbackMessage,
    isTVConnected,
    a.queue,
    t,
  ]);

  // A TV song ended and the host does not play: next entry, else clear the finished song. No
  // download wait: nobody would resume this timer, and a downloading head starts through the
  // download-wait screen once it is stored.
  const advanceAfterTvSong = useCallback(() => {
    // The user picked a song after the last one ended, and it is still starting
    if (isStartingSong()) return;
    advanceQueue(
      {
        queue: a.queue,
        popNext,
        onSelectSong: handleSelectSong,
        setNowPlaying,
        setRemoteSong,
        isTVConnected,
      },
      { clearRemoteSong: true },
    );
  }, [a.queue, popNext, handleSelectSong, setNowPlaying, isTVConnected, isStartingSong]);

  useMelodiqGlobalEvents({
    lastEvent: a.lastEvent,
    advanceAfterTvSong,
    playSongOnTV,
    setRemoteSong,
    setFeedbackMessage,
    handleSelectSong,
    manager: a.manager,
    isTVConnected,
    currentView: a.currentView,
    isClient: a.isClient,
    getSongById: a.getSongById,
    setSelectedSong,
    setCurrentView,
    selectedSong,
    remoteSong,
    songs: a.songs,
    activeParticipants: participants.activeParticipants,
    setActiveParticipants,
  });

  // A started song supersedes the song restored after a page reload
  if ((selectedSong || remoteSong) && restoredSong !== null) {
    setRestoredSong(null);
  }

  return {
    ...participants,
    singerSetup,
    selectedSong,
    setSelectedSong,
    remoteSong,
    setRemoteSong,
    restoredSong,
    setRestoredSong,
    sessionInstanceId,
    handleSelectSong,
    handlePlayingChange,
    handleSkipAndRequeue,
    handleExitSession,
  };
}
