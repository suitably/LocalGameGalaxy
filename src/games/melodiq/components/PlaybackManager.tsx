import { useRef, forwardRef, useImperativeHandle, useEffect } from 'react';
import { type Song, type SongMeta } from '../db';
import { type MelodiqSessionHandle } from '../gameplay/MelodiqSession';
import { PersistentSessionLayer } from './PersistentSessionLayer';
import { useNotify } from '../../../hooks/notifyContextCore';
import { isSongStarting } from '../hooks/startingSongStore';
import type { SelectSong } from '../hooks/useSongSelection';
import { useRestoredResume } from '../hooks/useRestoredResume';
import type { RestoredSong } from '../logic/savedPlayback';
import { MiniPlayer } from './MiniPlayer';
import { useQueue } from '../hooks/queueContext';
import { usePlaybackReporting } from '../hooks/usePlaybackReporting';
import { useHostStateStream } from '../hooks/useHostStateStream';
import type { HostGameState } from '../logic/hostStateStream';
import { useHostPlaybackCommands } from '../hooks/useHostRemoteCommands';
import { createMiniPlayerNextHandler, playNextOrExit } from '../hooks/miniPlayerNext';
import { createMiniPlayerToggleHandler } from '../hooks/miniPlayerToggle';
import { useMelodiqBackgroundPlayer } from '../hooks/useMelodiqBackgroundPlayer';
import { canSendRemoteCommand } from '../logic/remoteCommands';
import type { TvRemoteCommand } from '../logic/tvCommands';
import { useClientEngine } from '../phoneClientContext';
import { useTranslation } from 'react-i18next';
import type { SingerSetup } from '../hooks/useSingerSetup';
import type { MelodiqParticipant } from '../types';

interface PlaybackManagerProps {
  selectedSong: Song | null;
  remoteSong: SongMeta | null;
  isTVConnected: boolean;
  currentView: string;
  onExitSession: (forceHome?: boolean) => void;
  onMinimizeSession: () => void;
  onRestoreSession: () => void;
  onSelectSong: (...args: Parameters<SelectSong>) => void;
  sendRemoteCommand: (command: TvRemoteCommand) => void;
  setRemoteSong: (song: SongMeta | null) => void;
  onShowQueue: () => void;
  /** Delivers the host game state to the TV (`useTVMode().sendGameUpdate`). */
  sendTvState?: (state: HostGameState) => void;
  /** Song that was playing before the last page reload, restored from storage */
  restoredSong?: RestoredSong | null;
  /** Clears the restored song state in the parent once the user resumes */
  onClearRestoredSong?: () => void;
  /** True if this app is running in client/remote mode (no media rendering) */
  isClient?: boolean;
  /** The participants for the active song, from the queue */
  activeParticipants?: MelodiqParticipant[] | null;
  clientDeviceId?: string;
  singerSetup?: SingerSetup;
  sessionInstanceId?: number;
  /** Notifies parent when playback play/pause state changes */
  onPlayingChange?: (isPlaying: boolean) => void;
}

export interface PlaybackManagerHandle {
  togglePlay: () => void;
}

export const PlaybackManager = forwardRef<PlaybackManagerHandle, PlaybackManagerProps>(
  (props, ref) => {
    const {
      selectedSong,
      remoteSong,
      isTVConnected,
      currentView,
      onExitSession,
      onMinimizeSession,
      onRestoreSession,
      onSelectSong,
      sendRemoteCommand,
      setRemoteSong,
      onShowQueue,
      sendTvState,
      restoredSong = null,
      onClearRestoredSong,
      isClient = false,
      activeParticipants = null,
      clientDeviceId,
      singerSetup,
      sessionInstanceId = 0,
      onPlayingChange,
    } = props;

    const { t } = useTranslation();
    const { queue, popNext, setNowPlaying, nowPlaying } = useQueue();

    const sessionRef = useRef<MelodiqSessionHandle>(null);
    const publishState = useHostStateStream({ selectedSong, sendTvState, sessionRef, isClient });
    const { playbackState, setPlaybackState, handlePlaybackUpdate } = usePlaybackReporting(
      selectedSong,
      publishState,
    );
    const setFeedbackMessage = useNotify();

    const { initialTime, handleResume, resetResume } = useRestoredResume({
      selectedSong,
      restoredSong,
      onClearRestoredSong,
      onSelectSong,
    });

    const clientEngine = useClientEngine();
    const { sendClientCommand, isSessionPlaying } = isClient
      ? clientEngine
      : { sendClientCommand: undefined, isSessionPlaying: false };

    const actualIsPlaying = isClient
      ? isSessionPlaying
      : Boolean(selectedSong || remoteSong) && playbackState.isPlaying;

    const canControlPlayback = !isClient || canSendRemoteCommand(clientEngine.clientRole, 'next');
    const clientTogglePlay =
      isClient && sendClientCommand && canControlPlayback
        ? () => sendClientCommand(actualIsPlaying ? 'pause' : 'play')
        : undefined;

    useEffect(() => {
      onPlayingChange?.(actualIsPlaying);
      return () => {
        onPlayingChange?.(false);
      };
    }, [actualIsPlaying, onPlayingChange]);
    useImperativeHandle(ref, () => ({
      togglePlay: () => {
        if (selectedSong) sessionRef.current?.togglePlay();
      },
    }));

    const nextArgs = {
      sessionRef,
      queue,
      popNext,
      setNowPlaying,
      selectedSong,
      remoteSong,
      isTVConnected,
      isClient,
      currentView,
      sendClientCommand,
      sendRemoteCommand,
      setRemoteSong,
      setPlaybackState,
      setFeedbackMessage,
      waitingForDownloadText: t('melodiq.waiting_for_download'),
      onSelectSong,
      onExitSession,
      onRestoreSession,
    };
    const handleMiniPlayerNext = createMiniPlayerNextHandler(nextArgs);

    useHostPlaybackCommands(
      isClient,
      Boolean(selectedSong),
      queue.length,
      sessionRef,
      handleMiniPlayerNext,
    );

    const isInRestoredMode = !selectedSong && !remoteSong && !!restoredSong;

    // The song to display in the MiniPlayer (a phone: the host's now-playing song, then the queue)
    const queuedSong = (isClient ? nowPlaying : null) ?? queue[0]?.song ?? null;
    const miniPlayerSong =
      selectedSong || remoteSong || (isInRestoredMode ? restoredSong : queuedSong);

    const handleToggle = createMiniPlayerToggleHandler({
      sessionRef,
      selectedSong,
      remoteSong,
      isTVConnected,
      isPlaying: actualIsPlaying,
      clientTogglePlay,
      onResumeRestored: isInRestoredMode ? () => handleResume(false) : undefined,
      sendRemoteCommand,
      setPlaybackState,
      onRestoreSession,
      onNext: handleMiniPlayerNext,
    });
    const onScoreWaitingChange = useMelodiqBackgroundPlayer(
      isClient ? null : selectedSong || remoteSong,
      actualIsPlaying,
      isTVConnected,
      handleToggle,
      handleMiniPlayerNext,
    );

    return (
      <>
        {selectedSong && (
          <PersistentSessionLayer
            key={`${selectedSong.id}-${sessionInstanceId}`}
            ref={sessionRef}
            visible={currentView === 'Session'}
            song={selectedSong}
            initialTime={initialTime}
            onExit={(forceHome = false) => {
              if (!forceHome && isSongStarting()) return; // a second tap would skip that song
              setNowPlaying(null);
              resetResume();
              playNextOrExit(nextArgs, forceHome);
            }}
            onMinimize={onMinimizeSession}
            onPlaybackUpdate={handlePlaybackUpdate}
            muteAudio={isTVConnected || isClient}
            suppressResults={false}
            isClient={isClient}
            isPassive={isClient}
            activeSessionOverride={activeParticipants}
            clientDeviceId={clientDeviceId}
            singerSetup={singerSetup}
            hasTv={isTVConnected}
            onRequestTogglePlay={clientTogglePlay}
            onRequestNext={canControlPlayback ? handleMiniPlayerNext : undefined}
            onScoreWaitingChange={isClient ? undefined : onScoreWaitingChange}
          />
        )}

        {currentView === 'Home' && (
          <MiniPlayer
            song={miniPlayerSong}
            isPlaying={actualIsPlaying}
            progress={isInRestoredMode ? 0 : playbackState.progress}
            onTogglePlay={handleToggle}
            onNext={handleMiniPlayerNext}
            onMaximize={() => {
              if (selectedSong) {
                onRestoreSession();
              } else {
                // If remote, show feedback
                setFeedbackMessage(t('melodiq.playing_on_tv'));
              }
            }}
            onShowQueue={onShowQueue}
            queueLength={queue.length}
            isRestored={isInRestoredMode}
            onRestart={
              isInRestoredMode && (restoredSong?.currentTime ?? 0) > 0
                ? () => handleResume(true)
                : undefined
            }
            isClient={isClient}
            canControlPlayback={canControlPlayback}
          />
        )}
      </>
    );
  },
);

PlaybackManager.displayName = 'PlaybackManager';
