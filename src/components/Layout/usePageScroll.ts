/**
 * Scroll position of the hub and settings pages, which share one scroll box [ID: HOOK-PAGE-SCROLL]
 *
 * React keeps the box when only the page inside changes, and the browser restores the window's
 * scroll position only. A new page starts at the top; back and forward return to where it was.
 * The hub returns to its last position however it is opened, back and forward too: it keeps one filter
 * for all its history entries, so an older position may belong to another list (#2259). Home on the hub
 * itself goes to the top.
 */
import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const HUB = '/';

export function usePageScroll<T extends HTMLElement>() {
  const { key, pathname, search } = useLocation();
  const navigationType = useNavigationType();
  const box = useRef<T>(null);
  /** Scroll position per history entry. */
  const positions = useRef(new Map<string, number>());
  const hubPosition = useRef(0);
  const last = useRef({ key, pathname, search });

  // Before the effects of the page, which may scroll to a highlighted setting.
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { key, pathname, search };
    const el = box.current;
    if (!el) return; // a game: it scrolls by itself
    const onHub = pathname === HUB;
    const save = () => {
      positions.current.set(key, el.scrollTop);
      if (onHub) hubPosition.current = el.scrollTop;
    };
    if (onHub && before.pathname !== pathname) {
      el.scrollTop = hubPosition.current;
    } else if (navigationType === 'POP') {
      el.scrollTop = positions.current.get(key) ?? 0;
    } else if (before.pathname !== pathname) {
      el.scrollTop = 0;
    } else if (onHub && before.key !== key && before.search === search) {
      el.scrollTop = 0;
    }
    save();
    el.addEventListener('scroll', save, { passive: true });
    return () => el.removeEventListener('scroll', save);
  }, [key, pathname, search, navigationType]);

  return box;
}
