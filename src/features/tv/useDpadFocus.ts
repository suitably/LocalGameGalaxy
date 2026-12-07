/**
 * Moves the focus between the controls marked `data-dpad` inside `container` with the remote's
 * arrow keys (`logic/dpadFocus.ts`); Enter on the focused button clicks it as usual.
 */
import { useEffect, type RefObject } from 'react';
import { nextFocusIndex } from './logic/dpadFocus';

export function useDpadFocus(container: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const root = container.current;
      if (!root) return;
      const controls = Array.from(root.querySelectorAll<HTMLElement>('[data-dpad]'));
      const current = controls.findIndex((c) => c === document.activeElement);
      const next = nextFocusIndex(current, controls.length, event.key);
      if (next === null) return;
      event.preventDefault();
      controls[next].focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [container]);
}
