/**
 * `matchMedia` for `useMediaQuery` whose answers stand still while the browser prints (#2280).
 *
 * Paper is narrower than most windows, so width queries change between `beforeprint` and
 * `afterprint`. The browser has counted the pages by then: a layout that React rebuilds at that
 * moment and that gets longer loses its end on paper. `theme.ts` hands this to every
 * `useMediaQuery` of the app; CSS media queries are not affected.
 */
let printing = false;
const onPrintEnd = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', () => {
    printing = true;
  });
  window.addEventListener('afterprint', () => {
    printing = false;
    onPrintEnd.forEach((notify) => notify());
  });
}

/** The part of a `MediaQueryList` that `useMediaQuery` reads. */
type StableList = Pick<MediaQueryList, 'matches'> & {
  addEventListener: (type: 'change', notify: () => void) => void;
  removeEventListener: (type: 'change', notify: () => void) => void;
};

function stableList(query: string): StableList {
  // Rendered to a string there is no window, and no query matches (the default of MUI).
  const list = typeof window === 'undefined' ? undefined : window.matchMedia?.(query);
  let held = list?.matches ?? false;
  return {
    get matches() {
      if (!printing && list) held = list.matches;
      return held;
    },
    addEventListener: (type, notify) => {
      list?.addEventListener(type, notify);
      onPrintEnd.add(notify);
    },
    removeEventListener: (type, notify) => {
      list?.removeEventListener(type, notify);
      onPrintEnd.delete(notify);
    },
  };
}

export const printStableMatchMedia = stableList as unknown as typeof window.matchMedia;
