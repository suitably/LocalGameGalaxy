/**
 * Pausable countdown in seconds for the question round [ID: GAME-WHISPERWORD-COUNTDOWN]
 */
import { useEffect, useState } from 'react';
import { formatClock } from '../../../lib/utils/formatClock';

export function useCountdown(seconds: number, onDone: () => void) {
  const [left, setLeft] = useState(seconds);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (left <= 0) {
      onDone();
      return;
    }
    if (paused) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left, paused, onDone]);

  const label = formatClock(left);
  return { left, label, paused, togglePaused: () => setPaused((p) => !p) };
}
