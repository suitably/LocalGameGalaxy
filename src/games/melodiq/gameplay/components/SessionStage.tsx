import React, { useCallback } from 'react';
import { Box } from '@mui/material';
import { useStageChrome } from '../hooks/useStageChrome';
import { STAGE_CHROME_HIDE_MS, TV_STAGE_CHROME_HIDE_MS } from '../logic/stageChrome';
import type { MelodiqSessionCore } from '../hooks/useMelodiqSessionCore';
import { SessionTopControls } from './SessionTopControls';
import { SessionTransportControls } from './SessionTransportControls';
import { SessionScoreOverlay } from './SessionScoreOverlay';
import { NoSingerChip } from './NoSingerChip';
import { AudioFailedNotice } from './AudioFailedNotice';
import { MicFailedNotice } from './MicFailedNotice';
import { useMicTrouble } from '../hooks/useMicTrouble';
import { useBrowserPlayback } from '../hooks/useBrowserPlayback';
import { useMediaSilence } from '../hooks/useMediaSilence';
import { NoAudioNotice } from './NoAudioNotice';
import { SessionPauseOverlay } from './SessionPauseOverlay';
import { SessionBackgroundMedia } from './SessionBackgroundMedia';
import { SessionLyricsVisualizer } from './SessionLyricsVisualizer';
import { videoSeekTarget } from '../logic/videoGap';
import type { MelodiqSessionProps } from '../types';
import { safeMediaSrc } from '../../../../lib/url/safeUrl';

export interface SessionStageProps {
  session: MelodiqSessionProps;
  core: MelodiqSessionCore;
}

/** The playing stage: background media, top bar, transport, pitch lanes and lyrics. */
export const SessionStage: React.FC<SessionStageProps> = ({ session, core }) => {
  const {
    song,
    initialTime,
    onExit,
    hasHeader = false,
    muteAudio = false,
    passiveState,
    suppressResults = false,
    uiScale = 1.0,
    isMinimised,
    onRequestTogglePlay,
    onRequestNext,
  } = session;
  const { tvLayout, isPassive, isClient } = core.flags;
  const { settings, parsedSong, audioSrc, videoSrc, vocalsSrc, videoError, setVideoError } = core;
  const { switchTrack, audioCtrl, players, scoringCtrl, handleSongEndBound, singerQuestion } = core;
  const { audioRef, vocalsRef, audioFailed } = audioCtrl;
  const micTrouble = useMicTrouble(players, core.role);
  useMediaSilence(audioRef, audioSrc, audioCtrl.markAudioFailed);
  useBrowserPlayback({
    audioRef,
    audioSrc,
    isPassive,
    isBoardUp: audioCtrl.isFinished || audioCtrl.isPausedForScore,
    setIsPlaying: audioCtrl.setIsPlaying,
    safePlay: audioCtrl.safePlay,
  });
  // The song does not count as playing before both play() calls are answered: without the vocals,
  // it goes on alone
  const giveUpVocals = useCallback(() => vocalsRef.current?.pause(), [vocalsRef]);
  useMediaSilence(vocalsRef, vocalsSrc, giveUpVocals);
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
        // In flow below the GlobalHeader; the TV route gives it the whole screen
        position: 'relative',
        flex: 1,
        height: '100%',
        minHeight: 0,
        bgcolor: 'black',
        color: 'white',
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
        initialTime={videoSeekTarget(initialTime ?? 0, core.videoGapSec)}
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
          hasHeader={hasHeader}
          scoreDisplayRef={scoringCtrl.scoreDisplayRef}
          visiblePlayers={scoringCtrl.visiblePlayers}
          progressLineRef={scoringCtrl.progressLineRef}
          isUIVisible={chrome.visible}
        />
        {singerQuestion.canAsk && !singerQuestion.isOpen && (
          <NoSingerChip onClick={singerQuestion.ask} />
        )}
        {/* The TV mirrors the host and has no pointer; a phone without playback rights neither */}
        {!tvLayout && !audioFailed && !(isClient && !onRequestTogglePlay) && (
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
            hidden={isMinimised}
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
          onError={(e) => {
            console.warn('[Session] Audio element load error:', e);
            audioCtrl.markAudioFailed();
          }}
          onPlaying={audioCtrl.clearAudioFailure}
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
      {micTrouble && <MicFailedNotice trouble={micTrouble} />}
      {audioFailed && !audioCtrl.isPausedForScore && (
        <AudioFailedNotice
          actions={isPassive ? undefined : { onRetry: audioCtrl.togglePlay, onExit }}
        />
      )}

      <SessionPauseOverlay
        isPausedForScore={audioCtrl.isPausedForScore}
        suppressResults={suppressResults}
        players={players}
        onExit={onExit}
        onResume={audioCtrl.resumeFromScore}
        setIsPausedForScore={audioCtrl.setIsPausedForScore}
        onChooseSinger={singerQuestion.canAsk ? singerQuestion.ask : undefined}
      />
    </Box>
  );
};
