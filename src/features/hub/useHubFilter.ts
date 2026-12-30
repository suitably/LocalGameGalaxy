/**
 * The filter of the hub, kept while the app runs: the hub unmounts when a game opens and comes back
 * with the same list, so its scroll position (`usePageScroll`) still fits (#2259). In memory only:
 * a fresh start shows all areas [ID: HOOK-HUB-FILTER]
 */
import { useState } from 'react';
import type { AreaFilter } from './HubAreaFilter';

interface HubFilter {
  area: AreaFilter;
  /** Only games everyone plays on their own phone (party room). */
  ownDevices: boolean;
}

let kept: HubFilter = { area: 'all', ownDevices: false };
let rowPosition = 0;

/** Ref of the scrolling row of pills: a chosen pill further right is in view again too. */
function keepRowPosition(row: HTMLElement | null) {
  if (!row) return;
  row.scrollLeft = rowPosition;
  const save = () => {
    rowPosition = row.scrollLeft;
  };
  row.addEventListener('scroll', save, { passive: true });
  return () => row.removeEventListener('scroll', save);
}

export function useHubFilter() {
  const [filter, setFilter] = useState(kept);
  const change = (part: Partial<HubFilter>) => {
    kept = { ...kept, ...part };
    setFilter(kept);
  };
  return {
    ...filter,
    selectArea: (area: AreaFilter) => change({ area }),
    toggleOwnDevices: () => change({ ownDevices: !kept.ownDevices }),
    rowRef: keepRowPosition,
  };
}
