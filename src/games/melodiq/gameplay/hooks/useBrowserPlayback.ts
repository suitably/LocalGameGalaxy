import { useEffect, useRef } from 'react';
import {
  acceptPlayback,
  isPausedByBrowser,
  isPlayedByBrowser,
  pauseMedia,
  shouldPlayOn,
} from '../logic/askedPlayback';

interface UseBrowserPlaybackProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  audioSrc?: string | null;
  /** A passive screen follows the host (`usePassiveSync`), not its own browser. */
  isPassive: boolean;
  /** The score board is up: nothing may play under it. */
  isBoardUp: boolean;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  safePlay: () => Promise<void>;
}

/**
 * Follows a pause or start of the song that did not come from this app but from the browser
 * (`askedPlayback.ts`), so the stage never shows a song as playing that stands still (#2505). A
 * song stopped right after its start plays on by itself, once. For the component that renders the
 * `<audio>`: above it, a song whose notes load after its audio has no element yet.
 */
export function useBrowserPlayback(props: UseBrowserPlaybackProps) {
  const { audioRef, audioSrc, isPassive } = props;
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || isPassive) return;
    let startedAt = -Infinity;
    let playedOnAt = -Infinity;

    const onPlay = () => {
      if (isPlayedByBrowser(audio)) {
        if (latest.current.isBoardUp) {
          pauseMedia(audio);
          return;
        }
        acceptPlayback(audio, 'play');
        latest.current.setIsPlaying(true);
      }
      startedAt = performance.now();
    };
    const onPause = () => {
      if (!isPausedByBrowser(audio)) return;
      const now = performance.now();
      if (shouldPlayOn(now, startedAt, playedOnAt)) {
        playedOnAt = now;
        void latest.current.safePlay();
        return;
      }
      acceptPlayback(audio, 'pause');
      latest.current.setIsPlaying(false);
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
    };
  }, [audioRef, audioSrc, isPassive]);
}
