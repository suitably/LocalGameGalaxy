import { useEffect, useRef } from 'react';
import { pauseMedia } from '../logic/askedPlayback';

interface UseSongEndMarkProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  audioSrc?: string | null;
  /** The song's `#END`; null = the audio plays to its own end. */
  endSec: number | null;
  onEnd: () => void;
}

/**
 * Ends the song at its `#END` like the end of the audio file. Runs on every screen, as the
 * element's `ended` event does. Seeking back before the mark arms it again.
 */
export function useSongEndMark({ audioRef, audioSrc, endSec, onEnd }: UseSongEndMarkProps) {
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  });

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || endSec === null) return;
    let hasEnded = false;
    const check = () => {
      if (audio.currentTime < endSec) {
        hasEnded = false;
        return;
      }
      // At the end of the file `ended` reports it
      if (audio.paused || audio.ended) return;
      pauseMedia(audio); // stem and video follow (useLocalMediaSync)
      if (hasEnded) return;
      hasEnded = true;
      onEndRef.current();
    };
    audio.addEventListener('timeupdate', check);
    return () => audio.removeEventListener('timeupdate', check);
  }, [audioRef, audioSrc, endSec]);
}
