/**
 * Fits the table into its container, on mount and on window resize [ID: HOOK-TABLETOP-FIT]
 *
 * Zooms in on the pieces when they cover only a small part of the table (`logic/fitView.ts`);
 * with `focus` it centres that box instead (the phone's "My area", `logic/myArea.ts`), again when
 * its `key` changes: a new part comes into view, a zone the player moves or resizes keeps the view.
 */
import { useCallback, useEffect, useRef } from 'react';
import { contentBounds, fitView, type Box } from '../logic/fitView';
import { focusView, type AreaFocus } from '../logic/myArea';
import type { TabletopWidget } from '../logic/types';

export function useFitToScreen(
  containerRef: React.RefObject<HTMLDivElement | null>,
  game: {
    table: { width: number; height: number };
    widgets: Record<string, TabletopWidget>;
    hiddenZones?: Record<string, Box>;
  },
  setTransform: (t: { x: number; y: number; scale: number }) => void,
  setContainerSize: (size: { width: number; height: number }) => void,
  focus?: AreaFocus | null,
) {
  const { width, height } = game.table;
  const { widgets } = game;
  // Read at fit time only: moving a piece must not re-fit the view.
  const widgetsRef = useRef(widgets);
  const zonesRef = useRef(game.hiddenZones);
  const focusRef = useRef(focus);
  const focusKey = focus?.key;
  useEffect(() => {
    widgetsRef.current = widgets;
    zonesRef.current = game.hiddenZones;
    focusRef.current = focus;
  }, [widgets, game.hiddenZones, focus]);

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const { clientWidth, clientHeight } = el;
    if (clientWidth <= 0 || clientHeight <= 0) return;
    setContainerSize({ width: clientWidth, height: clientHeight });
    const size = { width, height };
    const container = { width: clientWidth, height: clientHeight };
    setTransform(
      focusRef.current
        ? focusView(container, focusRef.current.box)
        : fitView(container, size, contentBounds(widgetsRef.current, size, zonesRef.current)),
    );
  }, [containerRef, width, height, setTransform, setContainerSize]);

  useEffect(() => {
    fitToScreen();
    window.addEventListener('resize', fitToScreen);
    return () => window.removeEventListener('resize', fitToScreen);
  }, [fitToScreen, focusKey]);

  return fitToScreen;
}
