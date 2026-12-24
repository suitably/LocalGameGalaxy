import { useRef, useEffect } from 'react';
import { type SongWithNotes } from '../PitchVisualizer';
import { waitForCanPlay } from '../logic/audioResume';

interface UseAutostartPlaybackProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  songId: string;
  audioSrc?: string | null;
  initialTime?: number;
  isPassive: boolean;
  ready: boolean;
  /** A question to the host is open (YouTube videos, who sings). */
  isHeld: boolean;
  contentLoading: boolean;
  parsedSong: SongWithNotes | null;
  isFinished: boolean;
  safePlay: () => Promise<void>;
}

/** Starts the song once everything is loaded (not on a passive display). */
export function useAutostartPlayback({
  audioRef,
  vocalsRef,
  videoRef,
  songId,
  audioSrc,
  initialTime,
  isPassive,
  ready,
  isHeld,
  contentLoading,
  parsedSong,
  isFinished,
  safePlay,
}: UseAutostartPlaybackProps) {
  const hasStartedRef = useRef(false);
  useEffect(() => {
    hasStartedRef.current = false;
  }, [songId]);

  useEffect(() => {
    if (
      !hasStartedRef.current &&
      !isPassive &&
      ready &&
      !isHeld &&
      !contentLoading &&
      parsedSong &&
      audioSrc &&
      audioRef.current &&
      !isFinished
    ) {
      hasStartedRef.current = true;
      const startPlayback = async () => {
        const targetAudio = audioRef.current;
        if (!targetAudio) return;

        await waitForCanPlay(targetAudio, 1500);
        if (vocalsRef.current) {
          await waitForCanPlay(vocalsRef.current, 1500);
        }

        const startTime = initialTime && initialTime > 0 ? initialTime : 0;
        targetAudio.currentTime = startTime;
        if (videoRef.current) videoRef.current.currentTime = startTime;
        if (vocalsRef.current) vocalsRef.current.currentTime = startTime;

        try {
          await safePlay();
        } catch (e) {
          console.warn('[Session] Autostart playback deferred:', e);
        }
      };
      startPlayback();
    }
  }, [
    ready,
    isHeld,
    contentLoading,
    parsedSong,
    audioSrc,
    songId,
    isFinished,
    safePlay,
    initialTime,
    isPassive,
    audioRef,
    vocalsRef,
    videoRef,
  ]);
}
