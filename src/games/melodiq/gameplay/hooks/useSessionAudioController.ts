import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { type PassiveGameState } from '../../types';
import { usePlaybackControls } from './usePlaybackControls';
import { useAudioFailure } from './useAudioFailure';
import { useBrowserPlayback } from './useBrowserPlayback';
import { useLocalMediaSync } from './useLocalMediaSync';
import {
  useAudioPositionTracking,
  useAudioResumeOnSourceChange,
  useSessionVolumeSync,
} from './useSessionAudioElement';
import { useSessionKeyboardShortcuts } from './useSessionKeyboardShortcuts';
import { useWakeLock } from '../../../../hooks/useWakeLock';
import { useMelodiqSettings } from '../../hooks/settingsContextCore';
import { useYouTubeConsentGate } from './useYouTubeConsentGate';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';
import { videoSeekTarget } from '../logic/videoGap';
import { registerTvPlaybackCommand } from '../../logic/playbackActions';

export interface UseSessionAudioControllerOptions {
  audioSrc?: string | null;
  vocalsSrc?: string | null;
  videoSrc?: string | null;
  /** Video position at the start of the song in seconds (`#VIDEOGAP`). */
  videoGapSec: number;
  muteAudio?: boolean;
  songVolume: number;
  masterVolume: number;
  vocalsVolume?: number;
  audioPlaybackMode?: string;
  role: SessionRole;
  isMinimised?: boolean;
  passiveState?: PassiveGameState | null;
  onExit: (forceHome?: boolean) => void;
  onPlaybackUpdate?: (state: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    progress: number;
  }) => void;
}

export function useSessionAudioController({
  audioSrc,
  vocalsSrc,
  videoSrc,
  videoGapSec,
  muteAudio = false,
  songVolume,
  masterVolume,
  vocalsVolume = 1.0,
  audioPlaybackMode,
  role,
  isMinimised = false,
  passiveState,
  onExit,
  onPlaybackUpdate,
}: UseSessionAudioControllerOptions) {
  const { isPassive, isClient } = sessionFlags(role);
  const { settings } = useMelodiqSettings();
  // playback waits until the player answered the YouTube question (#645)
  const consentPending = useYouTubeConsentGate(videoSrc, settings.hideBackgroundVideo, {
    isPassive,
  }).pending;
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [isPausedForScore, setIsPausedForScore] = useState(false);
  const [duration, setDuration] = useState(0);
  const [passivePlayBlocked, setPassivePlayBlocked] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const vocalsRef = useRef<HTMLAudioElement>(null);
  const virtualTimeRef = useRef<number>(0);
  const seekVideo = useCallback(
    (songTimeSec: number) => {
      if (videoRef.current)
        videoRef.current.currentTime = videoSeekTarget(songTimeSec, videoGapSec);
    },
    [videoGapSec],
  );

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useWakeLock(isPlaying && !isFinished);

  // Track playback position to restore on mode/source changes
  const { lastPlaybackPosRef, lastPlaybackPosAtRef, pendingModeSwitchResumeRef } =
    useAudioPositionTracking({ audioRef, isPlaying, audioPlaybackMode });

  const { audioFailed, markAudioFailed, clearAudioFailure, reloadFailedAudio } = useAudioFailure({
    audioRef,
    vocalsRef,
    videoRef,
    audioSrc,
    isPassive,
    setIsPlaying,
  });

  const { togglePlay, pauseForScore, resumeFromScore, handleNext, safePlay } = usePlaybackControls({
    audioRef,
    vocalsRef,
    videoRef,
    isPlaying,
    setIsPlaying,
    isFinished,
    isPausedForScore,
    setIsPausedForScore,
    muteAudio,
    songVolume,
    masterVolume,
    vocalsVolume,
    videoGapSec,
    markAudioFailed,
    reloadFailedAudio,
  });

  useBrowserPlayback({
    audioRef,
    audioSrc,
    isPassive,
    isBoardUp: isFinished || isPausedForScore,
    setIsPlaying,
    safePlay,
  });

  // Seamless audio mode & source switch resume
  useAudioResumeOnSourceChange({
    audioRef,
    vocalsRef,
    seekVideo,
    lastPlaybackPosRef,
    lastPlaybackPosAtRef,
    pendingModeSwitchResumeRef,
    audioSrc,
    vocalsSrc,
    isPlaying,
    safePlay,
  });

  useLocalMediaSync({ audioRef, videoRef, vocalsRef, isPlaying, videoGapSec });

  // Audio metadata duration
  useEffect(() => {
    const audio = audioRef.current;
    if (audio && audioSrc) {
      audio.onloadedmetadata = () => setDuration(audio.duration);
    }
  }, [audioSrc]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
      if (vocalsRef.current) vocalsRef.current.pause();
      if (videoRef.current) videoRef.current.pause();
    };
  }, []);

  useSessionKeyboardShortcuts({
    audioRef,
    vocalsRef,
    seekVideo,
    isMinimised,
    isFinished,
    isPausedForScore,
    togglePlay,
    onExit,
  });

  // The host's mini player pauses/resumes a TV song that has no host game state to follow:
  // the same togglePlay as the space key
  useEffect(() => {
    if (!isPassive) return;
    return registerTvPlaybackCommand((command) => {
      if (isFinished || isPausedForScore) return;
      if ((command === 'PAUSE') === isPlayingRef.current) togglePlay();
    });
  }, [isPassive, togglePlay, isFinished, isPausedForScore, isPlayingRef]);

  useSessionVolumeSync({ audioRef, vocalsRef, muteAudio, songVolume, masterVolume, vocalsVolume });

  // Playback state update notifications
  const onPlaybackUpdateRef = useRef(onPlaybackUpdate);
  useEffect(() => {
    onPlaybackUpdateRef.current = onPlaybackUpdate;
  });

  useEffect(() => {
    if (onPlaybackUpdateRef.current) {
      onPlaybackUpdateRef.current({
        isPlaying: isPassive && passiveState ? passiveState.isPlaying : isPlaying,
        currentTime: audioRef.current?.currentTime || 0,
        duration: audioRef.current?.duration || 0,
        progress: audioRef.current?.duration
          ? (audioRef.current.currentTime / audioRef.current.duration) * 100
          : 0,
      });
    }
  }, [isPlaying, isPassive, passiveState?.isPlaying]);

  // Unblock passive playback
  const handlePassiveUnblock = useCallback(async () => {
    try {
      if (audioRef.current && passiveState?.currentTime) {
        audioRef.current.currentTime = passiveState.currentTime;
      }
      // Stem and video follow the instrumental (useLocalMediaSync)
      await audioRef.current?.play();
      setIsPlaying(true);
      setPassivePlayBlocked(false);
    } catch (e) {
      console.warn('[Session] Failed to unblock passive audio:', e);
    }
  }, [passiveState?.currentTime]);

  const timeProxyRef = useMemo(
    () => ({
      current: {
        get currentTime() {
          return isClient ? virtualTimeRef.current : audioRef.current?.currentTime || 0;
        },
        get paused() {
          return !isPlayingRef.current;
        },
        get isFinished() {
          return isFinished;
        },
        get ended() {
          return isFinished;
        },
        get readyState() {
          return isClient ? 4 : audioRef.current?.readyState || 0;
        },
      },
    }),
    [isClient, isFinished],
  );

  return {
    audioRef,
    vocalsRef,
    videoRef,
    seekVideo,
    virtualTimeRef,
    isPlaying,
    setIsPlaying,
    isFinished,
    setIsFinished,
    isPausedForScore,
    setIsPausedForScore,
    duration,
    audioFailed,
    markAudioFailed,
    clearAudioFailure,
    reloadFailedAudio,
    passivePlayBlocked,
    setPassivePlayBlocked,
    isPlayingRef,
    togglePlay,
    pauseForScore,
    resumeFromScore,
    handleNext,
    safePlay,
    timeProxyRef,
    handlePassiveUnblock,
    consentPending,
  };
}
