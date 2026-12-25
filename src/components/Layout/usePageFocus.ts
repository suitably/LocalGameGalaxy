/**
 * Moves the focus to the main content when another page opens [ID: HOOK-PAGE-FOCUS]
 *
 * Otherwise it stays on `<body>` or in the header, and a screen reader says nothing about the new
 * page. A page that focused something itself, and an open dialog, keep their focus.
 */
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

export const MAIN_CONTENT_ID = 'main-content';

function keepsFocus(main: HTMLElement): boolean {
  const active = document.activeElement;
  if (!active || active.closest('[aria-hidden="true"]')) return false;
  return main.contains(active) || active.closest('[role="dialog"], [role="menu"]') !== null;
}

export function usePageFocus(): void {
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);

  // After the effects of the page, so its own focus wins.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    const main = document.getElementById(MAIN_CONTENT_ID);
    if (main && !keepsFocus(main)) main.focus({ preventScroll: true });
  }, [pathname]);
}
