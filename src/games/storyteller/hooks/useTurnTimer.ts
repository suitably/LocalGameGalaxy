import { useState, useEffect, useRef } from 'react';

interface UseTurnTimerProps {
  durationSeconds: number;
  /** What is left of a turn that was interrupted; default the full time. */
  startSeconds?: number;
  isActive: boolean;
  onExpire?: () => void;
}

export interface UseTurnTimerReturn {
  timeLeft: number;
  percentRemaining: number;
  isExpiringSoon: boolean;
  isCritical: boolean;
}

/** Countdown of one turn: mount it anew for the next one (`key`). */
export const useTurnTimer = ({
  durationSeconds,
  startSeconds = durationSeconds,
  isActive,
  onExpire,
}: UseTurnTimerProps): UseTurnTimerReturn => {
  const [timeLeft, setTimeLeft] = useState<number>(Math.min(startSeconds, durationSeconds));
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  // Restart the countdown when the duration changes (adjusted during render).
  const [prevDuration, setPrevDuration] = useState(durationSeconds);
  if (durationSeconds !== prevDuration) {
    setPrevDuration(durationSeconds);
    setTimeLeft(durationSeconds);
  }

  useEffect(() => {
    if (!isActive || timeLeft <= 0) return;

    const tick = setTimeout(() => {
      setTimeLeft(timeLeft - 1);
      if (timeLeft === 1) onExpireRef.current?.();
    }, 1000);

    return () => clearTimeout(tick);
  }, [isActive, timeLeft]);

  const percentRemaining =
    durationSeconds > 0 ? Math.max(0, Math.min(100, (timeLeft / durationSeconds) * 100)) : 0;
  const isExpiringSoon = timeLeft > 0 && timeLeft <= 15;
  const isCritical = timeLeft > 0 && timeLeft <= 5;

  return {
    timeLeft,
    percentRemaining,
    isExpiringSoon,
    isCritical,
  };
};
