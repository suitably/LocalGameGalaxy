import { useEffect } from 'react';
import { useRouteActive } from '../../../../context/routeActiveContext';
import { isControlTarget } from '../logic/shortcutTarget';

interface UseSessionKeyboardShortcutsProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  vocalsRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** The stage is hidden behind the library or another view. */
  isMinimised: boolean;
  isFinished: boolean;
  isPausedForScore: boolean;
  togglePlay: () => void;
  onExit: (forceHome?: boolean) => void;
}

/**
 * Keyboard shortcuts of the stage; none while it is not on screen: minimised behind the library
 * (#1464), or Melodiq kept alive behind another page (#888).
 */
export function useSessionKeyboardShortcuts({
  audioRef,
  vocalsRef,
  videoRef,
  isMinimised,
  isFinished,
  isPausedForScore,
  togglePlay,
  onExit,
}: UseSessionKeyboardShortcutsProps) {
  const routeActive = useRouteActive();
  useEffect(() => {
    if (!routeActive || isMinimised) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
        return;
      }
      if (isControlTarget(e.target)) return;

      switch (e.key) {
        case ' ':
        case 'MediaPlayPause':
          e.preventDefault();
          e.stopPropagation();
          (document.activeElement as HTMLElement)?.blur();
          if (isFinished || isPausedForScore) {
            onExit(false);
          } else {
            togglePlay();
          }
          break;
        case 'ArrowRight':
        case 'MediaFastForward':
          if (audioRef.current) {
            e.preventDefault();
            e.stopPropagation();
            const newTime = Math.min(
              audioRef.current.duration || Infinity,
              audioRef.current.currentTime + 10,
            );
            audioRef.current.currentTime = newTime;
            if (vocalsRef.current) vocalsRef.current.currentTime = newTime;
            if (videoRef.current) videoRef.current.currentTime = newTime;
          }
          break;
        case 'ArrowLeft':
        case 'MediaRewind':
          if (audioRef.current) {
            e.preventDefault();
            e.stopPropagation();
            const newTime = Math.max(0, audioRef.current.currentTime - 10);
            audioRef.current.currentTime = newTime;
            if (vocalsRef.current) vocalsRef.current.currentTime = newTime;
            if (videoRef.current) videoRef.current.currentTime = newTime;
          }
          break;
        case 'Escape':
        case 'Backspace':
          e.preventDefault();
          e.stopPropagation();
          onExit();
          break;
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    routeActive,
    isMinimised,
    togglePlay,
    onExit,
    isFinished,
    isPausedForScore,
    audioRef,
    vocalsRef,
    videoRef,
  ]);
}
