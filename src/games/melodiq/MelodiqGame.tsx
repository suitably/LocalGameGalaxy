import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box } from '@mui/material';
import { initMelodiqI18n } from './i18n';
import { can } from './logic/permissions';
import { WebRTCProvider, WebRTCMockProvider } from './audio/WebRTCContext';
import { useWebRTC } from './audio/webRTCContextCore';
import { useMelodiqSettings } from './hooks/settingsContextCore';
import { useSongs } from './hooks/useSongsCore';
import { SongsProvider } from './hooks/useSongs';
import { useQueue, QueueProvider } from './hooks/useQueue';
import { useDownloads } from './hooks/useDownloads';
import { PhoneQueueBridge } from './components/PhoneQueueBridge';
import { HostSettingsRpcBridge } from './components/HostSettingsRpcBridge';
import { HostFeedbackBridge } from './components/HostFeedbackBridge';
import { PhoneClientEngine } from './PhoneClientEngine';
import { useClientEngine } from './phoneClientContext';
import { useTVMode } from './hooks/useTVMode';
import { useSearchFilters } from './hooks/useSearchFilters';
import { MelodiqHomeView } from './components/MelodiqHomeView';
import { MelodiqSubViews } from './components/MelodiqSubViews';
import { PlaybackFeedback } from './components/PlaybackFeedback';
import { useGameSettingsHost } from '../../context/GameSettingsContext';
import { useMelodiqNavigation } from './hooks/useMelodiqNavigation';
import { useMelodiqPlayback } from './hooks/useMelodiqPlayback';
import { useSongQueueDialog } from './hooks/useSongQueueDialog';
import { useGuardedDownloads } from './hooks/useGuardedDownloads';
import { PlaybackManager } from './components/PlaybackManager';
import { HostQueueDrawer } from './components/HostQueueDrawer';
import { SongActionDialogs } from './components/SongActionDialogs';
import { useMelodiqHeader } from './hooks/useMelodiqHeader';
import { usePlayedTonightSong } from './hooks/usePlayedTonightSong';
import { DownloadWaitScreen } from './components/DownloadWaitScreen';
import { PhoneWelcomeDialog } from './components/PhoneWelcomeDialog';

// Initialize i18n bundles at module load time to prevent setState side-effects during render
initMelodiqI18n();

const MelodiqGameContent: React.FC = () => {
  const [searchParams] = useSearchParams();
  const isClient = searchParams.get('role') === 'client';
  const { songs, refreshSongs, getSongById, isLoading, hasConnectionError, localLibrary } =
    useSongs();
  const { queue, popNext, setNowPlaying, addToQueue, addNext, nowPlaying, replaceItem } =
    useQueue();
  const { jobs } = useDownloads(isClient ? 0 : 2000);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const { manager, partyId, activeTrackerUrls } = useWebRTC();
  const {
    isTVConnected,
    playSongOnTV,
    lastEvent,
    sendRemoteCommand,
    sendGameUpdate,
    disconnectTV,
  } = useTVMode({ partyId, activeTrackerUrls, queue });
  const { settings } = useMelodiqSettings();
  const { clientRole, clientProfile } = useClientEngine();
  const searchFilterState = useSearchFilters(songs, jobs);

  const [showQueueDrawer, setShowQueueDrawer] = useState(false);

  const nav = useMelodiqNavigation();
  const { currentView, setCurrentView, handleSetCurrentView, handleCloseSubView } = nav;
  useGameSettingsHost({ audience: isClient ? 'client' : 'host', onClose: refreshSongs });

  const playback = useMelodiqPlayback({
    isClient,
    clientRole,
    isTVConnected,
    getSongById,
    addToQueue,
    setNowPlaying,
    playSongOnTV,
    sendRemoteCommand,
    setFeedbackMessage,
    setCurrentView,
    nowPlaying,
    popNext,
    jobs,
    queue,
    refreshSongs,
    replaceItem,
    songs,
    lastEvent,
    manager,
    currentView,
  });
  const { selectedSong, remoteSong, handleSelectSong } = playback;
  usePlayedTonightSong(isClient, selectedSong);

  useMelodiqHeader({
    currentView,
    setCurrentView: handleSetCurrentView,
    sessionTitle: selectedSong ? `${selectedSong.title} · ${selectedSong.artist}` : undefined,
    isClient,
    isTVConnected,
    disconnectTV,
    clientRole,
    onBackToHome: handleCloseSubView,
    onOpenLocalFolder: localLibrary.selectFolder,
  });

  const isGuest = isClient && !can(clientRole, 'request_song');
  const { selectedSongForQueue, queueDialogOpen, setQueueDialogOpen, handleSongLongPress } =
    useSongQueueDialog(isGuest, setFeedbackMessage);

  const { canDownload, handleDownloadOnly, handleDownloadAndQueue } = useGuardedDownloads(
    isClient,
    clientRole,
    { addToQueue, setFeedbackMessage },
  );

  if (currentView === 'DownloadWait') {
    return (
      <DownloadWaitScreen
        songTitle={selectedSong?.title || ''}
        artist={selectedSong?.artist || ''}
        onSkipAndRequeue={playback.handleSkipAndRequeue}
      />
    );
  }

  return (
    <Box
      sx={{
        // Anchor of the session layer
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        bgcolor: 'background.default',
        color: 'text.primary',
      }}
    >
      <MelodiqSubViews
        currentView={currentView}
        activePlaylistId={nav.activePlaylistId}
        onOpenPlaylist={nav.openPlaylist}
      />

      <MelodiqHomeView
        visible={currentView === 'Home' || currentView === 'Session'}
        searchFilterState={searchFilterState}
        songs={songs}
        jobs={jobs}
        isLoading={isLoading}
        hasConnectionError={hasConnectionError}
        refreshSongs={refreshSongs}
        isClient={isClient}
        isGuest={isGuest}
        canDownload={canDownload}
        viewMode={settings.defaultViewMode}
        handleSelectSong={handleSelectSong}
        handleSongLongPress={handleSongLongPress}
        handleDownloadAndQueue={handleDownloadAndQueue}
        handleDownloadOnly={handleDownloadOnly}
        onOpenPlaylist={nav.openPlaylist}
      />

      <PlaybackManager
        selectedSong={selectedSong}
        remoteSong={remoteSong}
        isTVConnected={isTVConnected}
        currentView={currentView}
        sessionInstanceId={playback.sessionInstanceId}
        onExitSession={playback.handleExitSession}
        onMinimizeSession={() => setCurrentView('Home')}
        onRestoreSession={() => setCurrentView('Session')}
        onSelectSong={handleSelectSong}
        sendRemoteCommand={sendRemoteCommand}
        setRemoteSong={playback.setRemoteSong}
        onShowQueue={() => setShowQueueDrawer(true)}
        sendTvState={sendGameUpdate}
        restoredSong={playback.restoredSong}
        onClearRestoredSong={() => playback.setRestoredSong(null)}
        isClient={isClient}
        activeParticipants={playback.activeParticipants}
        clientDeviceId={clientProfile?.deviceId}
        onPlayingChange={playback.handlePlayingChange}
      />
      <HostQueueDrawer
        open={showQueueDrawer}
        onClose={() => setShowQueueDrawer(false)}
        songParticipants={playback.songParticipants}
      />

      <SongActionDialogs
        selectedSongForQueue={selectedSongForQueue}
        queueDialogOpen={queueDialogOpen}
        setQueueDialogOpen={setQueueDialogOpen}
        isTVConnected={isTVConnected}
        handleSelectSong={handleSelectSong}
        addNext={addNext}
        addToQueue={addToQueue}
        refreshSongs={refreshSongs}
        setFeedbackMessage={setFeedbackMessage}
        isClient={isClient}
        clientRole={clientRole}
      />

      <PlaybackFeedback
        message={feedbackMessage}
        onClose={() => setFeedbackMessage(null)}
        anchorVertical="top"
      />
    </Box>
  );
};

export const MelodiqGame: React.FC = () => {
  const [searchParams] = useSearchParams();
  const isClient = searchParams.get('role') === 'client';

  return !isClient ? (
    <WebRTCProvider>
      <SongsProvider>
        <QueueProvider>
          <MelodiqGameContent />
          <PhoneQueueBridge />
          <HostSettingsRpcBridge />
          <HostFeedbackBridge />
        </QueueProvider>
      </SongsProvider>
    </WebRTCProvider>
  ) : (
    <PhoneClientEngine>
      <PhoneWelcomeDialog />
      <WebRTCMockProvider>
        <SongsProvider>
          <QueueProvider>
            <MelodiqGameContent />
          </QueueProvider>
        </SongsProvider>
      </WebRTCMockProvider>
    </PhoneClientEngine>
  );
};
