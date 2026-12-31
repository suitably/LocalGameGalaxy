import { useCallback, useRef, useState } from 'react';
import { pauseMedia } from '../logic/askedPlayback';

interface UseAudioFailureProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  audioSrc?: string | null;
  isPassive: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
}

/**
 * Whether the song's audio could not be loaded or played (server gone or silent, file missing,
 * unknown format). The failure belongs to the source it happened on: another source starts clean.
 */
export function useAudioFailure({
  audioRef,
  vocalsRef,
  videoRef,
  audioSrc,
  isPassive,
  setIsPlaying,
}: UseAudioFailureProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failedAtRef = useRef(0);

  const markAudioFailed = useCallback(() => {
    setFailedSrc(audioSrc ?? null);
    // A passive screen plays and pauses with the host only
    if (isPassive) return;
    // An element whose source failed is not `paused` by itself, and phones and TV are told that
    for (const ref of [audioRef, vocalsRef, videoRef]) pauseMedia(ref.current);
    setIsPlaying(false);
  }, [audioSrc, isPassive, setIsPlaying, audioRef, vocalsRef, videoRef]);

  const audioFailed = !!audioSrc && failedSrc === audioSrc;

  /** A TV's element is not paused: it plays by itself when a server that was silent answers. */
  const clearAudioFailure = useCallback(() => setFailedSrc(null), []);

  /** Before the next play(): an element with a failed source never plays again without `load()`,
   *  and one whose server went silent waits on the same dead connection. */
  const reloadFailedAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audioFailed || !audio) return;
    // load() puts the element back to 0, also when the reload before this one failed
    failedAtRef.current = audio.currentTime || failedAtRef.current;
    audio.load();
    audio.currentTime = failedAtRef.current;
    const vocals = vocalsRef.current;
    if (vocals && (vocals.error || vocals.readyState < 2)) vocals.load();
    setFailedSrc(null);
  }, [audioFailed, audioRef, vocalsRef]);

  return { audioFailed, markAudioFailed, clearAudioFailure, reloadFailedAudio };
}
