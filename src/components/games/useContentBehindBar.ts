/**
 * Tells whether content is behind a bar that sticks to the bottom [ID: HOOK-CONTENT-BEHIND-BAR]
 *
 * An empty marker stands where the content ends, right before the bar. While it is below the upper
 * edge of the bar, a part of the content is hidden (#2382). An `IntersectionObserver` watches it,
 * so nothing runs on every scroll event.
 */
import { useLayoutEffect, useState, type RefObject } from 'react';
import { scrollBoxOf } from './useBarScrollPadding';

/** Content that left through the top of the scroll box is not behind the bar. */
const ANY_HEIGHT = '1000000px';

export function useContentBehindBar(
  bar: RefObject<HTMLElement | null>,
  marker: RefObject<HTMLElement | null>,
  sticky: boolean,
): boolean {
  const [behind, setBehind] = useState(false);
  useLayoutEffect(() => {
    const barEl = bar.current;
    const end = marker.current;
    if (!sticky || !barEl || !end) return;
    // The marker must not move the bar: a parent with a `gap` puts one more around it.
    const parentGap = end.parentElement && parseFloat(getComputedStyle(end.parentElement).rowGap);
    end.style.setProperty('margin-bottom', `${-(parentGap || 0)}px`);

    const box = scrollBoxOf(barEl);
    let seen: IntersectionObserver | undefined;
    // The bar's height changes with its hint and the text size.
    const resized = new ResizeObserver(() => {
      const below = box ? parseFloat(getComputedStyle(box).paddingBottom) || 0 : 0;
      const last = end.previousElementSibling;
      // The empty room between the content and the marker may be behind the bar.
      const room = last ? end.getBoundingClientRect().top - last.getBoundingClientRect().bottom : 0;
      const covered = Math.floor(barEl.offsetHeight + below - Math.max(0, room));
      seen?.disconnect();
      seen = new IntersectionObserver(
        (entries) => setBehind(!entries[entries.length - 1].isIntersecting),
        { root: box, rootMargin: `${ANY_HEIGHT} 0px ${-covered}px 0px` },
      );
      seen.observe(end);
    });
    resized.observe(barEl);
    return () => {
      resized.disconnect();
      seen?.disconnect();
    };
  }, [bar, marker, sticky]);
  return sticky && behind;
}
