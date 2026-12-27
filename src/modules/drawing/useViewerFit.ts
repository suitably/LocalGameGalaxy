import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { ExcalidrawScenePayload } from './excalidrawScene';
import { cleanViewerAppState, type DrawingElement } from './excalidrawAnimation';

export interface ExcalidrawViewerApi {
  updateScene: (scene: ExcalidrawScenePayload) => void;
  scrollToContent?: (elements: unknown[], options?: Record<string, unknown>) => void;
}

/** When Excalidraw has taken over its container's size, also on a slow phone. */
const REFIT_DELAYS_MS = [50, 150, 350];

interface UseViewerFitOptions {
  api: ExcalidrawViewerApi | null;
  containerRef: RefObject<HTMLDivElement | null>;
  elementsToRender: DrawingElement[];
  orderedElements: DrawingElement[];
  scene: ExcalidrawScenePayload;
  sceneKey: string;
  viewportZoomFactor: number;
}

/** Pushes the (animated) elements into Excalidraw and keeps the drawing fitted to the viewport. */
export function useViewerFit({
  api,
  containerRef,
  elementsToRender,
  orderedElements,
  scene,
  sceneKey,
  viewportZoomFactor,
}: UseViewerFitOptions) {
  const hasFittedForSceneRef = useRef<string | null>(null);

  const fitToViewport = useCallback(() => {
    if (!api || typeof api.scrollToContent !== 'function' || orderedElements.length === 0) return;
    const el = containerRef.current;
    if (el && (el.clientWidth === 0 || el.clientHeight === 0)) {
      return;
    }
    try {
      api.scrollToContent(orderedElements, {
        fitToViewport: true,
        viewportZoomFactor,
        animate: false,
      });
    } catch (e) {
      console.warn('Excalidraw scrollToContent error', e);
    }
  }, [api, containerRef, orderedElements, viewportZoomFactor]);

  useEffect(() => {
    if (!api || typeof api.updateScene !== 'function') return;
    api.updateScene({
      elements: elementsToRender,
      appState: cleanViewerAppState(scene.appState),
      files: scene.files || {},
    });

    if (hasFittedForSceneRef.current !== sceneKey) {
      hasFittedForSceneRef.current = sceneKey;
      fitToViewport();
    }
  }, [elementsToRender, api, scene, fitToViewport, sceneKey]);

  // Fits on mount, dialog/accordion expansion and resize. Excalidraw scrolls by the size it knows
  // and learns a new one only after the container has it, so each fit is repeated (#1427).
  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    const fitRepeatedly = () => {
      timers.forEach(clearTimeout);
      fitToViewport();
      timers = REFIT_DELAYS_MS.map((delay) => setTimeout(fitToViewport, delay));
    };
    fitRepeatedly();

    const el = containerRef.current;
    let resizeObserver: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(fitRepeatedly);
      resizeObserver.observe(el);
    }

    return () => {
      resizeObserver?.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [fitToViewport, sceneKey, containerRef]);
}
