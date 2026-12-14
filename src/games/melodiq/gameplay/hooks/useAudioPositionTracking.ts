import { useRef, useEffect } from 'react';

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
