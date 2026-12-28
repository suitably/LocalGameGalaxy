/**
 * Tap or swipe up on a hand card of the phone controller [ID: HOOK-TABLETOP-CARD-SWIPE]
 *
 * The card has `touch-action: pan-x`, so the browser scrolls the hand on a sideways movement and
 * ends the gesture here with `pointercancel`. A tap is the browser's click (mouse, touch, screen
 * reader) unless the pointer moved in between.
 */
import { useRef, useState, type PointerEvent } from 'react';

/** A pointer that moved this far (px) in any direction is no tap. */
const TAP_SLOP = 10;
/** The click that ends a movement comes within this time (ms); on touch there may be none at all. */
const CLICK_DELAY = 300;

export function useCardSwipe(onTap: () => void, onSwipeUp: () => void) {
  const [offsetY, setOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const start = useRef<{ x: number; y: number; time: number } | null>(null);
  const moved = useRef(false);
  const endedAt = useRef(0);

  const reset = () => {
    start.current = null;
    setOffsetY(0);
    setIsDragging(false);
  };

  return {
    offsetY,
    isDragging,
    /** For the click and the keys: a click that ends a movement does nothing. */
    tap: () => {
      if (!moved.current || Date.now() - endedAt.current > CLICK_DELAY) onTap();
      moved.current = false;
    },
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        start.current = { x: e.clientX, y: e.clientY, time: Date.now() };
        moved.current = false;
        setIsDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (!start.current) return;
        const dx = e.clientX - start.current.x;
        const dy = e.clientY - start.current.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) >= TAP_SLOP) moved.current = true;
        setOffsetY(Math.min(0, dy));
      },
      onPointerUp: () => {
        if (!start.current) return;
        endedAt.current = Date.now();
        const fast = endedAt.current - start.current.time < 250;
        reset();
        if (offsetY < -100 || (offsetY < -50 && fast)) onSwipeUp();
      },
      onPointerCancel: () => {
        moved.current = false; // no click follows
        reset();
      },
    },
  };
}
