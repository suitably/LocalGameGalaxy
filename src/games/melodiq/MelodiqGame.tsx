import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Box } from '@mui/material';
import { GameHelpDialog } from '../../components/common/GameHelp';
import { can } from './logic/permissions';
import { WebRTCProvider, WebRTCMockProvider } from './audio/WebRTCContext';
import { useWebRTC } from './audio/webRTCContextCore';
import { useMelodiqSettings } from './hooks/settingsContextCore';
import { useSongs } from './hooks/useSongsCore';
import { SongsProvider } from './hooks/useSongs';
import { QueueProvider } from './hooks/QueueProvider';
import { useQueue } from './hooks/queueContext';
import { useDownloads, useGuardedDownloads } from './hooks/useDownloads';
import { HostRoomBridge } from './components/HostRoomBridge';
import { HostedElsewhereNote } from './components/HostedElsewhereNote';
import { PhoneHostOffer } from './components/PhoneHostOffer';
import { PhoneClientEngine } from './PhoneClientEngine';
import { useClientEngine } from './phoneClientContext';
import { useTVMode } from './hooks/useTVMode';
import { useSearchFilters } from './hooks/useSearchFilters';
import { MelodiqHomeView } from './components/MelodiqHomeView';
import { MelodiqSubViews } from './components/MelodiqSubViews';
import { useNotify } from '../../hooks/notifyContextCore';
import { useGameSettingsHost } from '../../context/GameSettingsContext';
import { useMelodiqNavigation } from './hooks/useMelodiqNavigation';
import { useMelodiqPlayback } from './hooks/useMelodiqPlayback';
import { useSongQueueDialog } from './hooks/useSongQueueDialog';
import { PlaybackManager } from './components/PlaybackManager';
import { HostQueueDrawer } from './components/HostQueueDrawer';
import { SongActionDialogs } from './components/SongActionDialogs';
import { useMelodiqHeader } from './hooks/useMelodiqHeader';
import { usePlayedTonightSong } from './hooks/usePlayedTonightSong';
import { DownloadWaitScreen } from './components/DownloadWaitScreen';
import { PhoneWelcomeDialog } from './components/PhoneWelcomeDialog';

// Initialize i18n bundles at module load time to prevent setState side-effects during render

const MelodiqGameContent: React.FC = () => {
  const [searchParams] = useSearchParams();
  const isClient = searchParams.get('role') === 'client';
  const { songs, refreshSongs, getSongById, isLoading, hasConnectionError, localLibrary } =
    useSongs();
  const queueValue = useQueue();
  const { queue, addToQueue, addNext } = queueValue;
  const { jobs } = useDownloads(isClient ? 0 : 2000);
  const setFeedbackMessage = useNotify();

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

  const { canDownload, handleDownloadOnly, handleDownloadAndQueue } = useGuardedDownloads(
    isClient,
    clientRole,
    { addToQueue, setFeedbackMessage },
  );

  const playback = useMelodiqPlayback({
    ...queueValue,
    isClient,
    clientRole,
    isTVConnected,
    getSongById,
    playSongOnTV,
    sendRemoteCommand,
    setFeedbackMessage,
    setCurrentView,
    retryDownload: handleDownloadAndQueue,
    jobs,
    refreshSongs,
    songs,
    lastEvent,
    manager,
    currentView,
  });
  const { selectedSong, remoteSong, handleSelectSong } = playback;
  usePlayedTonightSong(isClient, selectedSong);

  const { helpOpen, closeHelp } = useMelodiqHeader({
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
        songAwaitsPhone={playback.singerSetup.awaitsPhone}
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
        singerSetup={isClient ? undefined : playback.singerSetup}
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
      <GameHelpDialog i18nKey="melodiq.help" open={helpOpen} onClose={closeHelp} />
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
          <HostedElsewhereNote />
          <MelodiqGameContent />
          <HostRoomBridge />
        </QueueProvider>
      </SongsProvider>
    </WebRTCProvider>
  ) : (
    <PhoneClientEngine>
      <PhoneWelcomeDialog />
      <PhoneHostOffer />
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
