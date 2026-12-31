import { useCallback, useRef, useEffect } from 'react';
import { createLogger } from '../../../../lib/logger';
import { pauseMedia, playMedia } from '../logic/askedPlayback';
import { isAutoplayBlocked } from '../logic/autoplayPolicy';
import { videoSeekTarget, videoTimeAt } from '../logic/videoGap';

const log = createLogger('MelodiqSession');

interface UsePlaybackControlsProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  isFinished: boolean;
  isPausedForScore: boolean;
  setIsPausedForScore: React.Dispatch<React.SetStateAction<boolean>>;
  muteAudio: boolean;
  songVolume: number;
  masterVolume: number;
  vocalsVolume: number;
  /** Video position at the start of the song in seconds (`#VIDEOGAP`). */
  videoGapSec: number;
  /** The song's audio cannot be loaded or played (`useAudioFailure`). */
  markAudioFailed: () => void;
  reloadFailedAudio: () => void;
}

export function usePlaybackControls({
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
}: UsePlaybackControlsProps) {
  const playPromiseRef = useRef<Promise<void> | null>(null);
  const paramsRef = useRef({ songVolume, masterVolume, vocalsVolume, muteAudio });
  useEffect(() => {
    paramsRef.current = { songVolume, masterVolume, vocalsVolume, muteAudio };
  }, [songVolume, masterVolume, vocalsVolume, muteAudio]);

  const pauseForScore = useCallback(() => {
    if (audioRef.current) {
      pauseMedia(audioRef.current);
      if (vocalsRef.current) vocalsRef.current.pause();
      if (videoRef.current) videoRef.current.pause();
    }
    setIsPlaying(false);
    if (!isFinished) setIsPausedForScore(true);
  }, [isFinished, setIsPlaying, setIsPausedForScore, audioRef, vocalsRef, videoRef]);

  const safePlay = useCallback(async () => {
    if (!audioRef.current) return;
    if (audioRef.current.error) {
      markAudioFailed();
      return;
    }
    const currentPos = audioRef.current.currentTime;
    const {
      songVolume: sVol,
      masterVolume: mVol,
      vocalsVolume: vVol,
      muteAudio: isMuted,
    } = paramsRef.current;
    const targetVocalsTime = Math.max(0, currentPos);

    // Synchronize stems unconditionally before playing to guarantee zero initial desync.
    // If vocal stem currentTime is not aligned, seek and await seeked before calling play().
    if (vocalsRef.current) {
      if (Math.abs(vocalsRef.current.currentTime - targetVocalsTime) > 0.001) {
        await new Promise<void>((resolve) => {
          const vocal = vocalsRef.current;
          if (!vocal) return resolve();
          let timeoutId: ReturnType<typeof setTimeout> | undefined = undefined;
          const onSeeked = () => {
            clearTimeout(timeoutId);
            vocal.removeEventListener('seeked', onSeeked);
            resolve();
          };
          timeoutId = setTimeout(() => {
            vocal.removeEventListener('seeked', onSeeked);
            resolve();
          }, 200);
          vocal.addEventListener('seeked', onSeeked, { once: true });
          vocal.currentTime = targetVocalsTime;
        });
      }
    }

    const videoPos = videoSeekTarget(currentPos, videoGapSec);
    if (videoRef.current && Math.abs(videoRef.current.currentTime - videoPos) > 0.05) {
      videoRef.current.currentTime = videoPos;
    }

    // Apply volume settings before every play() call
    audioRef.current.volume = isMuted ? 0 : sVol * mVol;
    if (vocalsRef.current) {
      vocalsRef.current.volume = isMuted ? 0 : vVol * mVol;
    }

    try {
      const playPromises: Promise<void>[] = [];
      // The browser blocks play() without a user gesture (a song a phone started, #1025): the
      // session must then stay "paused", or the next play command would pause it.
      if (audioRef.current) {
        playPromises.push(
          playMedia(audioRef.current).catch((e: unknown) => {
            console.warn('Audio play failed', e);
            // A pause or a new source interrupted this play(); a later one may be under way
            const isInterrupted = (e as { name?: unknown } | null)?.name === 'AbortError';
            if (!isInterrupted && !isAutoplayBlocked(e)) markAudioFailed();
          }),
        );
      }
      if (vocalsRef.current && vocalsRef.current.src && !vocalsRef.current.error) {
        playPromises.push(
          vocalsRef.current.play().catch((e) => console.warn('Vocals play failed', e)),
        );
      }
      // The video is decoration: audio and lyrics never wait for it (a buffering video
      // would otherwise hold back isPlaying). useLocalMediaSync aligns it once it runs.
      if (
        videoRef.current &&
        videoTimeAt(currentPos, videoGapSec) >= 0 &&
        (videoRef.current.src ||
          typeof (videoRef.current as HTMLVideoElement).play === 'function') &&
        !videoRef.current.error
      ) {
        videoRef.current.play().catch((e) => console.warn('Video play failed', e));
      }
      playPromiseRef.current = Promise.all(playPromises).then(() => {});
      await playPromiseRef.current;
      // Read only now: the song may have been stopped while the vocals still loaded
      setIsPlaying(audioRef.current?.paused === false);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        log.debug('Playback aborted (likely fast skip)');
      } else {
        console.error('[Session] Playback failed', error);
      }
      setIsPlaying(false);
    } finally {
      playPromiseRef.current = null;
    }
  }, [audioRef, vocalsRef, videoRef, setIsPlaying, markAudioFailed, videoGapSec]);

  const resumeFromScore = useCallback(() => {
    setIsPausedForScore(false);
    if (audioRef.current && !isFinished) {
      reloadFailedAudio();
      safePlay();
    }
  }, [isFinished, safePlay, reloadFailedAudio, setIsPausedForScore, audioRef]);

  const togglePlay = useCallback(() => {
    if (isPausedForScore) {
      resumeFromScore();
      return;
    }

    if (audioRef.current) {
      if (isPlaying) {
        pauseMedia(audioRef.current);
        if (vocalsRef.current) vocalsRef.current.pause();
        if (videoRef.current) videoRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.volume = muteAudio ? 0 : songVolume * masterVolume;
        reloadFailedAudio();
        safePlay();
      }
    }
  }, [
    isPlaying,
    songVolume,
    masterVolume,
    muteAudio,
    isPausedForScore,
    resumeFromScore,
    safePlay,
    reloadFailedAudio,
    audioRef,
    vocalsRef,
    videoRef,
    setIsPlaying,
  ]);

  const handleNext = useCallback((): boolean => {
    if (!isFinished && !isPausedForScore) {
      pauseForScore();
      return true;
    }
    return false;
  }, [isFinished, isPausedForScore, pauseForScore]);

  return {
    togglePlay,
    pauseForScore,
    resumeFromScore,
    handleNext,
    safePlay,
    playPromiseRef,
  };
}
