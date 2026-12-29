/**
 * Moves the focus to a game's next screen when the address stays the same [ID: HOOK-SCREEN-FOCUS]
 *
 * The button that started the game or ended the phase is gone then, the focus falls to `<body>` and
 * a screen reader says nothing (#2212). Another page is the job of `usePageFocus`.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { MAIN_CONTENT_ID } from './usePageFocus';

const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const CONTROL = 'a[href], button, input, select, textarea, [tabindex="0"]';

/** The heading of the screen, unless a control stands before it: Tab would then pass that control over. */
function screenHeading(root: HTMLElement): HTMLElement | null {
  const first = Array.from(root.querySelectorAll<HTMLElement>(`${HEADING}, ${CONTROL}`)).find(
    (el) => !el.closest('[aria-hidden="true"]'),
  );
  return first?.matches(HEADING) ? first : null;
}

function focusQuietly(el: HTMLElement, options?: FocusOptions): void {
  if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
  // Nothing to operate here, so no focus ring, like on the main content.
  el.style.outline = 'none';
  el.focus(options);
}

/**
 * Call it with a value that differs per screen (phase, round …). The first screen is left alone.
 * What the player or the new screen focused keeps the focus; while a dialog has it, the move waits
 * until the dialog is gone. `within` limits it to a part of the page, e.g. a card that turns.
 */
export function useScreenFocus(
  screen: string | number | boolean | null | undefined,
  within?: RefObject<HTMLElement | null>,
): void {
  const last = useRef(screen);
  /** What this hook focused; nobody chose it, so the next screen may take the focus from it. */
  const placed = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (last.current === screen) return;
    last.current = screen;

    const move = () => {
      const main = document.getElementById(MAIN_CONTENT_ID);
      const root = within?.current ?? main;
      const active = document.activeElement;
      const free =
        !active || active === document.body || active === main || active === placed.current;
      if (!root || !free) return;
      const heading = screenHeading(root);
      if (heading) focusQuietly(heading);
      else focusQuietly(root, { preventScroll: true });
      placed.current = heading ?? root;
    };

    if (!document.activeElement?.closest('[role="dialog"]')) {
      move();
      return;
    }
    const observer = new MutationObserver(() => {
      if (document.activeElement?.closest('[role="dialog"]')) return;
      observer.disconnect();
      move();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [screen, within]);
}
