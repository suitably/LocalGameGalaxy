import { useState, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type React from 'react';
import { useMelodiqSettings } from '../../hooks/settingsContextCore';
import { useWebRTC } from '../../audio/webRTCContextCore';
import { useScreenOrientation } from '../../../../hooks/useScreenOrientation';
import { useMediaLoaders } from './useMediaLoaders';
import { useSessionPlayers } from './useSessionPlayers';
import { useSessionEnd } from './useSessionEnd';
import { useSessionNext } from './useSessionNext';
import { usePassiveSync } from './usePassiveSync';
import { useSessionAudioController } from './useSessionAudioController';
import { useAutostartPlayback } from './useAutostartPlayback';
import { useSingerQuestion } from './useSingerQuestion';
import { useSessionScoringController } from './useSessionScoringController';
import { useSongEndMark } from './useSongEndMark';
import { useSongVocals } from './useSongVocals';
import { useSessionResultsBroadcast } from './useHostSessionBroadcasts';
import { songEndSec, songStartSec } from '../../logic/songRange';
import type { MelodiqSessionHandle, MelodiqSessionProps } from '../types';
import { deriveSessionRole, sessionFlags } from '../logic/sessionRole';
import { videoGapOf } from '../logic/videoGap';
import type { PlayerRuntime } from './PlayerRuntime';
import type { SessionResult } from './useSessionEnd';
type SetPlayers = React.Dispatch<React.SetStateAction<PlayerRuntime[]>>;

/** All state of a running session: media, audio, players, scoring, passive sync and the handle. */
export function useMelodiqSessionCore(
  props: MelodiqSessionProps,
  ref: React.ForwardedRef<MelodiqSessionHandle>,
) {
  const {
    song,
    initialTime,
    onExit,
    isMinimised,
    onPlaybackUpdate,
    isTVMode,
    muteAudio = false,
    isPassive,
    passiveState,
    activeSessionOverride = null,
    isClient,
    clientDeviceId,
    hasTv,
    suppressResults = false,
    onScoreWaitingChange,
    singerSetup,
  } = props;
  // Who this screen is, derived once; hooks take the role and read stable flags from it
  const role = useMemo(
    () => deriveSessionRole({ isClient, isPassive, isTVMode, hasTv }),
    [isClient, isPassive, isTVMode, hasTv],
  );
  const flags = useMemo(() => sessionFlags(role), [role]);
  const { settings } = useMelodiqSettings();
  const { manager, activePeers } = useWebRTC();
  useScreenOrientation('landscape');

  const [results, setResults] = useState<SessionResult[]>([]);
  const { parsedSong, contentLoading, loadError } = useSongVocals(song);
  const startSec = songStartSec(parsedSong?.headers);

  const {
    audioSrc,
    videoSrc,
    vocalsSrc,
    needsFolderAccess,
    videoError,
    setVideoError,
    folderInputRef,
    handleFolderInputChange,
  } = useMediaLoaders(song, parsedSong, role, settings.audioPlaybackMode ?? 'separated');

  // `useSessionPlayers` needs `switchTrack` and returns `setPlayers`: the ref breaks the cycle
  const setPlayersRef = useRef<SetPlayers | null>(null);
  const switchTrack = useCallback(
    (playerIndex: number, trackIndex: number) => {
      setPlayersRef.current?.((prev) => {
        const newPlayers = [...prev];
        const p = newPlayers[playerIndex];
        if (p) {
          p.trackIndex =
            parsedSong?.tracks && trackIndex < parsedSong.tracks.length ? trackIndex : 0;
          p.activeSegments = {};
        }
        return newPlayers;
      });
    },
    [parsedSong],
  );

  const videoGapSec = videoGapOf(parsedSong?.headers, song);
  const audioCtrl = useSessionAudioController({
    audioSrc,
    vocalsSrc,
    videoSrc,
    videoGapSec,
    muteAudio,
    songVolume: settings.songVolume,
    masterVolume: settings.masterVolume,
    vocalsVolume: settings.vocalsVolume ?? 1.0,
    audioPlaybackMode: settings.audioPlaybackMode,
    role,
    isMinimised,
    passiveState,
    onExit,
    onPlaybackUpdate,
  });

  const { players, setPlayers, playersRef } = useSessionPlayers({
    manager,
    activePeers,
    parsedSong,
    song,
    switchTrack,
    onExit,
    audioRef: audioCtrl.audioRef,
    vocalsRef: audioCtrl.vocalsRef,
    seekVideo: audioCtrl.seekVideo,
    activeSessionOverride,
    role,
    startSec,
  });

  useEffect(() => {
    setPlayersRef.current = setPlayers;
  }, [setPlayers]);

  const isLoaded = !contentLoading && !!parsedSong;
  const singerQuestion = useSingerQuestion({
    setup: singerSetup,
    players,
    // One question at a time
    isReady: isLoaded && !!audioSrc && !audioCtrl.consentPending,
    isPlaying: audioCtrl.isPlaying,
    isFinished: audioCtrl.isFinished,
  });

  useAutostartPlayback({
    audioRef: audioCtrl.audioRef,
    vocalsRef: audioCtrl.vocalsRef,
    seekVideo: audioCtrl.seekVideo,
    songId: song.id,
    audioSrc,
    initialTime: initialTime || startSec,
    isPassive: flags.isPassive,
    ready: isLoaded,
    isHeld: audioCtrl.consentPending || singerQuestion.holdsStart,
    contentLoading,
    parsedSong,
    isFinished: audioCtrl.isFinished,
    safePlay: audioCtrl.safePlay,
  });

  const { handleSongEnd: handleSongEndBound } = useSessionEnd({
    playersRef,
    song,
    setResults,
    setIsFinished: audioCtrl.setIsFinished,
    setIsPlaying: audioCtrl.setIsPlaying,
    videoRef: audioCtrl.videoRef,
    role,
  });

  useSongEndMark({
    audioRef: audioCtrl.audioRef,
    audioSrc,
    endSec: songEndSec(parsedSong?.headers),
    onEnd: handleSongEndBound,
  });

  const handleNext = useSessionNext({
    audioRef: audioCtrl.audioRef,
    vocalsRef: audioCtrl.vocalsRef,
    videoRef: audioCtrl.videoRef,
    playersRef,
    parsedSong,
    micLatency: settings.micLatency || 0,
    isFinished: audioCtrl.isFinished,
    isPausedForScore: audioCtrl.isPausedForScore,
    pauseForNext: audioCtrl.handleNext,
    handleSongEnd: handleSongEndBound,
  });

  const scoringCtrl = useSessionScoringController({
    players,
    audioRef: audioCtrl.audioRef,
    vocalsRef: audioCtrl.vocalsRef,
    videoRef: audioCtrl.videoRef,
    virtualTimeRef: audioCtrl.virtualTimeRef,
    isPlayingRef: audioCtrl.isPlayingRef,
    parsedSong,
    goldenNoteMultiplier: settings.goldenNoteMultiplier,
    role,
    passiveState,
    duration: audioCtrl.duration,
    micLatency: settings.micLatency || 0,
    onPlaybackUpdate,
    activeSessionOverride,
    clientDeviceId,
    customLayouts: settings.customLayouts,
  });

  usePassiveSync({
    role,
    passiveState: passiveState || null,
    clientDeviceId,
    players,
    setPlayers,
    playersRef,
    scoreDisplayRef: scoringCtrl.scoreDisplayRef,
    audioRef: audioCtrl.audioRef,
    isPlayingRef: audioCtrl.isPlayingRef,
    setIsPlaying: audioCtrl.setIsPlaying,
    setIsFinished: audioCtrl.setIsFinished,
    setIsPausedForScore: audioCtrl.setIsPausedForScore,
    setPassivePlayBlocked: audioCtrl.setPassivePlayBlocked,
    reloadFailedAudio: audioCtrl.reloadFailedAudio,
    virtualTimeRef: audioCtrl.virtualTimeRef,
  });

  useSessionResultsBroadcast({
    enabled: flags.broadcastsResults,
    isFinished: audioCtrl.isFinished,
    songId: song.id,
    results,
  });

  // Score board up (paused after "next", or the song ended): the header panel says so (#913)
  const scoreWaiting = !suppressResults && (audioCtrl.isPausedForScore || audioCtrl.isFinished);
  useEffect(() => {
    if (!onScoreWaitingChange) return;
    onScoreWaitingChange(scoreWaiting);
    return () => onScoreWaitingChange(false);
  }, [scoreWaiting, onScoreWaitingChange]);

  useImperativeHandle(
    ref,
    () => ({
      togglePlay: audioCtrl.togglePlay,
      isPlaying: audioCtrl.isPlaying,
      getDuration: () => audioCtrl.audioRef.current?.duration || 0,
      getCurrentTime: () => audioCtrl.audioRef.current?.currentTime || 0,
      finishSong: handleSongEndBound,
      isFinished: audioCtrl.isFinished,
      pauseForScore: audioCtrl.pauseForScore,
      resumeFromScore: audioCtrl.resumeFromScore,
      isPausedForScore: audioCtrl.isPausedForScore,
      handleNext,
    }),
    [audioCtrl, handleSongEndBound, handleNext],
  );

  return {
    settings,
    parsedSong,
    videoGapSec,
    contentLoading,
    loadError,
    audioSrc,
    videoSrc,
    vocalsSrc,
    needsFolderAccess,
    videoError,
    setVideoError,
    folderInputRef,
    handleFolderInputChange,
    switchTrack,
    audioCtrl,
    players,
    results,
    scoringCtrl,
    singerQuestion,
    handleSongEndBound,
    role,
    flags,
  };
}

export type MelodiqSessionCore = ReturnType<typeof useMelodiqSessionCore>;
