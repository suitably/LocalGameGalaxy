/**
 * Scroll position of the hub and settings pages, which share one scroll box [ID: HOOK-PAGE-SCROLL]
 *
 * React keeps the box when only the page inside changes, and the browser restores the window's
 * scroll position only. A new page starts at the top; back and forward return to where it was.
 */
import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

export function usePageScroll<T extends HTMLElement>() {
  const { key, pathname } = useLocation();
  const navigationType = useNavigationType();
  const box = useRef<T>(null);
  /** Scroll position per history entry. */
  const positions = useRef(new Map<string, number>());
  const lastPath = useRef(pathname);

  // Before the effects of the page, which may scroll to a highlighted setting.
  useLayoutEffect(() => {
    const samePage = lastPath.current === pathname;
    lastPath.current = pathname;
    const el = box.current;
    if (!el) return; // a game: it scrolls by itself
    const saved = positions.current;
    if (navigationType === 'POP') {
      el.scrollTop = saved.get(key) ?? 0;
    } else {
      if (!samePage) el.scrollTop = 0;
      saved.set(key, el.scrollTop);
    }
    const save = () => saved.set(key, el.scrollTop);
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, [key, pathname, navigationType]);

  return box;
}
