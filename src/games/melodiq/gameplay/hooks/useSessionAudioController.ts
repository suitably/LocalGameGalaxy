import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { type PassiveGameState } from '../../types';
import { type SongWithNotes } from '../PitchVisualizer';
import { usePlaybackControls } from './usePlaybackControls';
import { useLocalMediaSync } from './useLocalMediaSync';
import { useAudioPositionTracking } from './useAudioPositionTracking';
import { useAudioResumeOnSourceChange } from './useAudioResumeOnSourceChange';
import { useSessionKeyboardShortcuts } from './useSessionKeyboardShortcuts';
import { useAutostartPlayback } from './useAutostartPlayback';
import { useSessionVolumeSync } from './useSessionVolumeSync';
import { useWakeLock } from '../../../../hooks/useWakeLock';
import { useMelodiqSettings } from '../../hooks/settingsContextCore';
import { useYouTubeConsentGate } from './useYouTubeConsentGate';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';
import { registerTvPlaybackCommand } from '../../logic/playbackActions';

export interface UseSessionAudioControllerOptions {
  songId: string;
  audioSrc?: string | null;
  vocalsSrc?: string | null;
  videoSrc?: string | null;
  initialTime?: number;
  muteAudio?: boolean;
  songVolume: number;
  masterVolume: number;
  vocalsVolume?: number;
  audioPlaybackMode?: string;
  role: SessionRole;
  passiveState?: PassiveGameState | null;
  ready: boolean;
  contentLoading: boolean;
  parsedSong: SongWithNotes | null;
  onExit: (forceHome?: boolean) => void;
  onPlaybackUpdate?: (state: {
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    progress: number;
  }) => void;
}

export function useSessionAudioController({
  songId,
  audioSrc,
  vocalsSrc,
  videoSrc,
  initialTime,
  muteAudio = false,
  songVolume,
  masterVolume,
  vocalsVolume = 1.0,
  audioPlaybackMode,
  role,
  passiveState,
  ready,
  contentLoading,
  parsedSong,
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

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useWakeLock(isPlaying && !isFinished);

  // Track playback position to restore on mode/source changes
  const { lastPlaybackPosRef, lastPlaybackPosAtRef, pendingModeSwitchResumeRef } =
    useAudioPositionTracking({ audioRef, isPlaying, audioPlaybackMode });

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
  });

  // Seamless audio mode & source switch resume
  useAudioResumeOnSourceChange({
    audioRef,
    vocalsRef,
    videoRef,
    lastPlaybackPosRef,
    lastPlaybackPosAtRef,
    pendingModeSwitchResumeRef,
    audioSrc,
    vocalsSrc,
    isPlaying,
    safePlay,
  });

  useLocalMediaSync({ audioRef, videoRef, vocalsRef, isPlaying });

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
    videoRef,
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

  useAutostartPlayback({
    audioRef,
    vocalsRef,
    videoRef,
    songId,
    audioSrc,
    initialTime,
    isPassive,
    ready,
    consentPending,
    contentLoading,
    parsedSong,
    isFinished,
    safePlay,
  });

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
    virtualTimeRef,
    isPlaying,
    setIsPlaying,
    isFinished,
    setIsFinished,
    isPausedForScore,
    setIsPausedForScore,
    duration,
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
  };
}
