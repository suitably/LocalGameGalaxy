/** Lets a finger scroll the page past an MUI slider without moving it (#2207). */

/** The browser may scroll up and down and zoom from the slider; sideways belongs to the slider. */
export const SLIDER_TOUCH_ACTION = 'pan-y pinch-zoom';

/** Movement in px after which a touch counts as a swipe; browsers use 10 to 15. */
const SLOP = 10;

interface Gesture {
  touch: Touch;
  /** `held`: the slider does not know of the touch yet. `left`: it never will. */
  phase: 'held' | 'dragging' | 'left';
  /** False when the touch stopped a scrolling page: it is then no tap on the slider. */
  canTap: boolean;
}

/**
 * MUI sets the value on `touchstart`, when nobody knows yet whether the finger will scroll. This
 * holds that event back and hands it on once the finger moved sideways or was lifted in place.
 * For horizontal sliders. Returns the clean-up.
 */
export function holdSliderTouches(slider: HTMLElement): () => void {
  let gesture: Gesture | null = null;
  let handingOn = false;

  const handOn = (type: 'touchstart' | 'touchend', touch: Touch) => {
    handingOn = true;
    slider.dispatchEvent(new TouchEvent(type, { bubbles: true, changedTouches: [touch] }));
    handingOn = false;
  };
  const ownTouch = (event: TouchEvent) =>
    Array.from(event.changedTouches).find((t) => t.identifier === gesture?.touch.identifier);

  const onStart = (event: TouchEvent) => {
    if (handingOn) return;
    event.stopPropagation();
    if (event.touches.length > 1) {
      // A second finger zooms; it does not end a drag that is under way.
      if (gesture?.phase === 'held') gesture.phase = 'left';
      return;
    }
    gesture = { touch: event.changedTouches[0], phase: 'held', canTap: event.cancelable };
  };

  const onMove = (event: TouchEvent) => {
    const now = ownTouch(event);
    if (!gesture || !now) return;
    if (gesture.phase === 'held') {
      const dx = Math.abs(now.clientX - gesture.touch.clientX);
      const dy = Math.abs(now.clientY - gesture.touch.clientY);
      if (Math.max(dx, dy) < SLOP) return;
      gesture.phase = dx > dy ? 'dragging' : 'left';
      if (gesture.phase === 'dragging') handOn('touchstart', gesture.touch);
    }
    // The page stays where it is for the rest of the drag, also when the finger drifts up or down.
    if (gesture.phase === 'dragging' && event.cancelable) event.preventDefault();
  };

  const onEnd = (event: TouchEvent) => {
    if (handingOn || !gesture || !ownTouch(event)) return;
    if (gesture.phase === 'held' && gesture.canTap) {
      handOn('touchstart', gesture.touch);
      // Otherwise the browser follows up with mouse events that set the value a second time.
      if (event.cancelable) event.preventDefault();
    }
    gesture = null;
  };

  // MUI does not listen for `touchcancel` and would go on following the next finger.
  const onCancel = (event: TouchEvent) => {
    const touch = ownTouch(event);
    if (gesture?.phase === 'dragging' && touch) handOn('touchend', touch);
    if (touch) gesture = null;
  };

  // Not passive: `preventDefault` needs it, and `cancelable` only tells a stopped scroll then.
  slider.addEventListener('touchstart', onStart, { capture: true, passive: false });
  slider.addEventListener('touchmove', onMove, { passive: false });
  slider.addEventListener('touchend', onEnd, { passive: false });
  slider.addEventListener('touchcancel', onCancel);
  return () => {
    slider.removeEventListener('touchstart', onStart, { capture: true });
    slider.removeEventListener('touchmove', onMove);
    slider.removeEventListener('touchend', onEnd);
    slider.removeEventListener('touchcancel', onCancel);
  };
}
