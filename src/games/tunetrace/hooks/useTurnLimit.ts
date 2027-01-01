import { useCallback, useEffect, useState } from 'react';
import type { PlayerStatus } from './useSongPlayer';

/** "Next song" comes up where "Place song" was; a tap in the last moment must not reach it. */
const REST_MS = 1000;

/**
 * The time limit of one turn. It runs from the moment the song plays, goes on while the song is
 * paused, and starts anew when the video turns out not to play here.
 */
export function useTurnLimit(seconds: number, onTimeUp: () => void) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [isResting, setIsResting] = useState(false);

  useEffect(() => {
    if (!isResting) return;
    const timer = setTimeout(() => setIsResting(false), REST_MS);
    return () => clearTimeout(timer);
  }, [isResting]);

  const followSong = useCallback(
    (status: PlayerStatus) =>
      setEndsAt((now) => {
        if (status === 'playing') return now ?? Date.now() + seconds * 1000;
        return status === 'paused' ? now : null;
      }),
    [seconds],
  );
  const timeUp = useCallback(() => {
    setIsResting(true);
    onTimeUp();
  }, [onTimeUp]);

  return { endsAt, isResting, followSong, timeUp };
}
