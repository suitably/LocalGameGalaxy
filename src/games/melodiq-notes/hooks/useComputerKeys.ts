/**
 * Whether computer keys play the instruments on this device [ID: GAME-MELODIQ-NOTES-COMPUTER-KEYS]
 */
import { useEffect, useState } from 'react';
import { useIsTouchDevice } from '../../../hooks/useBreakpoint';

/**
 * True where the stage should name computer keys: on every device with a mouse or trackpad, and on
 * a touch device as soon as a key of a connected keyboard is pressed. The on-screen keyboard does
 * not count: it only types into fields.
 */
export function useComputerKeys(): boolean {
  const touch = useIsTouchDevice();
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!touch || pressed) return;
    const onKey = (e: KeyboardEvent) => {
      const field = e.target instanceof Element && e.target.closest('input, textarea');
      if (!field && /^(Key|Digit|Arrow|Space|Tab)/.test(e.code)) setPressed(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [touch, pressed]);
  return !touch || pressed;
}
