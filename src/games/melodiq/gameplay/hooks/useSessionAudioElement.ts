import { useRef, useEffect } from 'react';
import { resolveResumeTime, waitForCanPlay } from '../logic/audioResume';
import { registerDirectVolume } from '../../logic/playbackActions';

interface UseAudioPositionTrackingProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  isPlaying: boolean;
  audioPlaybackMode?: string;
}

/**
 * Tracks the playback position and snapshots it when `audioPlaybackMode` changes, so
 * `useAudioResumeOnSourceChange` can restore it after the source switch. Returns the position
 * refs that hook reads.
 */
export function useAudioPositionTracking({
  audioRef,
  isPlaying,
  audioPlaybackMode,
}: UseAudioPositionTrackingProps) {
  const lastPlaybackPosRef = useRef<number>(0);
  const lastPlaybackPosAtRef = useRef<number>(0);
  const wasPlayingBeforeSwitchRef = useRef<boolean>(false);
  const pendingModeSwitchResumeRef = useRef<{ time: number; shouldPlay: boolean } | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const updatePos = () => {
      if (audio.currentTime > 0) {
        lastPlaybackPosRef.current = audio.currentTime;
        lastPlaybackPosAtRef.current = performance.now();
        wasPlayingBeforeSwitchRef.current = isPlaying || (!audio.paused && !audio.ended);
      }
    };
    audio.addEventListener('timeupdate', updatePos);
    return () => audio.removeEventListener('timeupdate', updatePos);
  }, [isPlaying, audioRef]);

  // Snapshot state when audioPlaybackMode changes
  const prevModeRef = useRef(audioPlaybackMode);
  useEffect(() => {
    if (prevModeRef.current !== audioPlaybackMode) {
      prevModeRef.current = audioPlaybackMode;
      if (lastPlaybackPosRef.current > 0) {
        pendingModeSwitchResumeRef.current = {
          time: lastPlaybackPosRef.current,
          shouldPlay: wasPlayingBeforeSwitchRef.current || isPlaying,
        };
      }
    }
  }, [audioPlaybackMode, isPlaying]);

  return { lastPlaybackPosRef, lastPlaybackPosAtRef, pendingModeSwitchResumeRef };
}

interface UseAudioResumeOnSourceChangeProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  lastPlaybackPosRef: React.RefObject<number>;
  lastPlaybackPosAtRef: React.RefObject<number>;
  pendingModeSwitchResumeRef: React.RefObject<{ time: number; shouldPlay: boolean } | null>;
  audioSrc?: string | null;
  vocalsSrc?: string | null;
  isPlaying: boolean;
  safePlay: () => Promise<void>;
}

/** Seamless audio mode & source switch resume: seeks the new source to the old position. */
export function useAudioResumeOnSourceChange({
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
}: UseAudioResumeOnSourceChangeProps) {
  const prevAudioSrcRef = useRef(audioSrc);
  const prevVocalsSrcRef = useRef(vocalsSrc);
  useEffect(() => {
    const srcChanged = prevAudioSrcRef.current !== audioSrc;
    const vocalsChanged = prevVocalsSrcRef.current !== vocalsSrc;
    prevAudioSrcRef.current = audioSrc;
    prevVocalsSrcRef.current = vocalsSrc;

    if (!srcChanged && !vocalsChanged) return;

    const resumeInfo = pendingModeSwitchResumeRef.current;
    const shouldPlay = resumeInfo ? resumeInfo.shouldPlay : isPlaying;
    const resumeTime = resolveResumeTime(
      lastPlaybackPosRef.current,
      lastPlaybackPosAtRef.current,
      performance.now(),
      shouldPlay,
      resumeInfo?.time,
    );

    if (resumeTime !== null && resumeTime > 0) {
      const resumePlayback = async () => {
        const audio = audioRef.current;
        const vocals = vocalsRef.current;

        if (srcChanged && audio) {
          if (audio.readyState < 2) await waitForCanPlay(audio, 800);
          audio.currentTime = resumeTime;
          if (videoRef.current) {
            videoRef.current.currentTime = resumeTime;
          }
        }

        if (vocals) {
          if (vocals.readyState < 2) await waitForCanPlay(vocals, 800);
          const targetVocalsTime = Math.max(0, audio ? audio.currentTime : resumeTime);
          vocals.currentTime = targetVocalsTime;
        }

        pendingModeSwitchResumeRef.current = null;

        if (shouldPlay) {
          try {
            await safePlay();
          } catch (e) {
            console.warn('[Session] Resume after audio mode switch failed:', e);
          }
        }
      };

      resumePlayback();
    }
  }, [
    audioSrc,
    vocalsSrc,
    safePlay,
    isPlaying,
    audioRef,
    vocalsRef,
    videoRef,
    lastPlaybackPosRef,
    lastPlaybackPosAtRef,
    pendingModeSwitchResumeRef,
  ]);
}

interface UseSessionVolumeSyncProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  muteAudio: boolean;
  songVolume: number;
  masterVolume: number;
  vocalsVolume: number;
}

/** Dynamic volume sync: the settings, plus direct volume changes from the remote. */
export function useSessionVolumeSync({
  audioRef,
  vocalsRef,
  muteAudio,
  songVolume,
  masterVolume,
  vocalsVolume,
}: UseSessionVolumeSyncProps) {
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muteAudio ? 0 : songVolume * masterVolume;
    }
    if (vocalsRef.current) {
      vocalsRef.current.volume = muteAudio ? 0 : vocalsVolume * masterVolume;
    }

    return registerDirectVolume((detail) => {
      if (!detail) return;
      const effectiveMaster =
        detail.masterVolume !== undefined ? detail.masterVolume : masterVolume;
      const effectiveSong = detail.songVolume !== undefined ? detail.songVolume : songVolume;
      const effectiveVocals =
        detail.vocalsVolume !== undefined ? detail.vocalsVolume : vocalsVolume;

      if (
        audioRef.current &&
        (detail.songVolume !== undefined || detail.masterVolume !== undefined)
      ) {
        audioRef.current.volume = muteAudio
          ? 0
          : Math.max(0, Math.min(1, effectiveSong * effectiveMaster));
      }
      if (
        vocalsRef.current &&
        (detail.vocalsVolume !== undefined || detail.masterVolume !== undefined)
      ) {
        vocalsRef.current.volume = muteAudio
          ? 0
          : Math.max(0, Math.min(1, effectiveVocals * effectiveMaster));
      }
    });
  }, [muteAudio, songVolume, masterVolume, vocalsVolume, audioRef, vocalsRef]);
}
