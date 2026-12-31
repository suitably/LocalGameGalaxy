/**
 * Keeps the focused control out from under a bar that sticks to the bottom [ID: HOOK-BAR-SCROLL-PADDING]
 *
 * The browser scrolls a focused control only to the edge of the scroll box, which is behind the
 * bar (#2212). This tells the scroll box around the bar how much of its lower end is covered.
 */
import { useEffect, type RefObject } from 'react';

/** Room for the focus ring and the bar's shadow. */
const GAP = 8;
const COVERED = '--bar-covered';

/**
 * For the controls of the bar: they are in the covered part themselves and always visible, so
 * without this the page would jump each time one of them gets the focus.
 */
export const inBarSx = {
  scrollMarginTop: `var(${COVERED}, 0px)`,
  scrollMarginBottom: `calc(-1 * var(${COVERED}, 0px))`,
};

export function scrollBoxOf(el: HTMLElement): HTMLElement | null {
  let box = el.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  return box;
}

export function useBarScrollPadding(bar: RefObject<HTMLElement | null>, sticky: boolean): void {
  useEffect(() => {
    const el = bar.current;
    const box = el && scrollBoxOf(el);
    if (!sticky || !box) return;
    // The bar's height changes with its hint and the text size.
    const observer = new ResizeObserver(() => {
      const below = parseFloat(getComputedStyle(box).paddingBottom) || 0;
      const covered = `${Math.ceil(el.offsetHeight + below + GAP)}px`;
      box.style.scrollPaddingBottom = covered;
      el.style.setProperty(COVERED, covered);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      box.style.scrollPaddingBottom = '';
    };
  }, [bar, sticky]);
}
