import React from 'react';
import { Box } from '@mui/material';
import { useStageChrome } from '../hooks/useStageChrome';
import { STAGE_CHROME_HIDE_MS, TV_STAGE_CHROME_HIDE_MS } from '../logic/stageChrome';
import type { MelodiqSessionCore } from '../hooks/useMelodiqSessionCore';
import { SessionTopControls } from './SessionTopControls';
import { SessionTransportControls } from './SessionTransportControls';
import { SessionScoreOverlay } from './SessionScoreOverlay';
import { NoAudioNotice } from './NoAudioNotice';
import { SessionPauseOverlay } from './SessionPauseOverlay';
import { SessionBackgroundMedia } from './SessionBackgroundMedia';
import { SessionLyricsVisualizer } from './SessionLyricsVisualizer';
import type { MelodiqSessionProps } from '../types';
import { safeMediaSrc } from '../../../../lib/url/safeUrl';
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from '../../../../lib/safeArea';

export interface SessionStageProps {
  session: MelodiqSessionProps;
  core: MelodiqSessionCore;
}

/** The playing stage: background media, header, transport, pitch lanes and lyrics. */
export const SessionStage: React.FC<SessionStageProps> = ({ session, core }) => {
  const {
    song,
    initialTime,
    onExit,
    onMinimize,
    muteAudio = false,
    passiveState,
    suppressResults = false,
    uiScale = 1.0,
    onRequestTogglePlay,
    onRequestNext,
  } = session;
  const { tvLayout, isPassive, isClient } = core.flags;
  const { settings, parsedSong, audioSrc, videoSrc, vocalsSrc, videoError, setVideoError } = core;
  const { switchTrack, audioCtrl, players, scoringCtrl, handleSongEndBound } = core;
  const { audioRef, vocalsRef } = audioCtrl;
  // Phone, host and TV alike: the header is a title card at song start and while paused.
  const chrome = useStageChrome(
    audioCtrl.isPlaying,
    tvLayout ? TV_STAGE_CHROME_HIDE_MS : STAGE_CHROME_HIDE_MS,
  );

  // A TV gets the host's settings via SETTINGS_UPDATE, so its own settings apply everywhere
  const activeLyricsScale = settings.lyricsScale ?? 1.0;
  const activeLyricsZoom = settings.enableLyricsZoom ?? false;
  const activeLyricsLines = settings.lyricsLines ?? 2;
  const activeLyricsPosition = settings.lyricsPosition ?? 'bottom';

  return (
    <Box
      {...chrome.stageHandlers}
      sx={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        // Fixed ignores the padded PersistentSessionLayer parent: pad here (black stays behind the bars)
        pt: SAFE_TOP,
        pb: SAFE_BOTTOM,
        pl: SAFE_LEFT,
        pr: SAFE_RIGHT,
        boxSizing: 'border-box',
        bgcolor: 'black',
        color: 'white',
        zIndex: 1300,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <SessionBackgroundMedia
        videoSrc={videoSrc}
        hideBackgroundVideo={settings.hideBackgroundVideo}
        fallbackBackgroundUrl={settings.fallbackBackgroundUrl}
        videoRef={audioCtrl.videoRef}
        initialTime={initialTime}
        videoError={videoError}
        showVideoErrors={settings.showVideoErrors}
        setVideoError={setVideoError}
        passivePlayBlocked={audioCtrl.passivePlayBlocked}
        isPassive={isPassive}
        hostYouTubeConsent={passiveState?.youTubeConsent}
        onPassiveUnblock={audioCtrl.handlePassiveUnblock}
      />

      <Box
        sx={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          pointerEvents: 'none',
        }}
      >
        <SessionTopControls
          artist={song.artist}
          title={song.title}
          uiScale={uiScale}
          tvLayout={tvLayout}
          onMinimize={onMinimize}
          scoreDisplayRef={scoringCtrl.scoreDisplayRef}
          visiblePlayers={scoringCtrl.visiblePlayers}
          progressLineRef={scoringCtrl.progressLineRef}
          isUIVisible={chrome.visible}
        />
        {/* The TV mirrors the host and has no pointer; a phone without playback rights neither */}
        {!tvLayout && !(isClient && !onRequestTogglePlay) && (
          <SessionTransportControls
            visible={chrome.visible}
            isPlaying={audioCtrl.isPlaying}
            onTogglePlay={onRequestTogglePlay ?? audioCtrl.togglePlay}
            onNext={onRequestNext}
          />
        )}

        <Box
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
            minHeight: 0,
            pt: scoringCtrl.visiblePlayers.length === 0 ? 0 : tvLayout ? 12 : 10,
          }}
        >
          <SessionLyricsVisualizer
            visiblePlayers={scoringCtrl.visiblePlayers}
            allPlayers={players}
            parsedSong={parsedSong!}
            timeProxyRef={audioCtrl.timeProxyRef}
            lyricsUiScale={uiScale * activeLyricsScale}
            activeLyricsZoom={activeLyricsZoom}
            activeLyricsLines={activeLyricsLines}
            activeLyricsPosition={activeLyricsPosition}
            gridLayout={scoringCtrl.gridLayout}
            showDebugOverlay={settings.showDebugOverlay}
            showNoteLabels={settings.showNoteLabels}
            uiScale={uiScale}
            onSwitchTrack={switchTrack}
          />
        </Box>

        <SessionScoreOverlay
          showDevSlider={settings.showDevSlider}
          devPitchOverride={scoringCtrl.devPitchOverride}
          onDevPitchChange={scoringCtrl.setDevPitchOverride}
        />
      </Box>

      {audioSrc && (
        <audio
          ref={audioRef}
          src={safeMediaSrc(audioSrc)}
          preload="auto"
          onEnded={handleSongEndBound}
          muted={muteAudio}
          onError={(e) => console.warn('[Session] Audio element load error:', e)}
          style={{ display: 'none' }}
        />
      )}
      {vocalsSrc && (
        <audio
          ref={vocalsRef}
          src={safeMediaSrc(vocalsSrc)}
          preload="auto"
          muted={muteAudio}
          onError={(e) => console.warn('[Session] Vocals element load error:', e)}
          style={{ display: 'none' }}
        />
      )}
      {!audioSrc && !isClient && <NoAudioNotice />}

      <SessionPauseOverlay
        isPausedForScore={audioCtrl.isPausedForScore}
        suppressResults={suppressResults}
        players={players}
        onExit={onExit}
        onResume={audioCtrl.resumeFromScore}
        setIsPausedForScore={audioCtrl.setIsPausedForScore}
      />
    </Box>
  );
};
