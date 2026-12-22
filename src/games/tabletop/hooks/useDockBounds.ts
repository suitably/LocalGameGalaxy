/**
 * Visible viewport and hand-dock drop zone of the table [ID: GAME-TABLETOP-DOCK-BOUNDS]
 *
 * Follows `visualViewport`, so browser chrome, pinch zoom and the on-screen keyboard are taken
 * into account. Coordinates are client coordinates, as in pointer events.
 */
import { useSyncExternalStore } from 'react';

/** Height of the hand dock below the table: dropping there puts a widget in the hand. */
export const DOCK_HEIGHT = 156;

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport;
  window.addEventListener('resize', onChange);
  viewport?.addEventListener('resize', onChange);
  viewport?.addEventListener('scroll', onChange);
  return () => {
    window.removeEventListener('resize', onChange);
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
  };
}

type Viewport = Pick<Window, 'innerWidth' | 'innerHeight' | 'visualViewport'>;

export const visibleWidth = (win: Viewport) => win.visualViewport?.width ?? win.innerWidth;

/** Client y below which the pointer is over the dock. */
export const dockTopOf = ({ visualViewport, innerHeight }: Viewport) =>
  (visualViewport ? visualViewport.offsetTop + visualViewport.height : innerHeight) - DOCK_HEIGHT;

/** Without a window (server render): a small phone. */
const serverWidth = () => 360;
const serverDockTop = () => 640 - DOCK_HEIGHT;

export function useDockBounds() {
  const width = useSyncExternalStore(subscribe, () => visibleWidth(window), serverWidth);
  const dockTop = useSyncExternalStore(subscribe, () => dockTopOf(window), serverDockTop);
  return { width, dockTop };
}
