import { useRef, useEffect } from 'react';
import { resolveResumeTime, waitForCanPlay } from '../logic/audioResume';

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
