import { useCallback, useEffect, useRef, type RefObject } from 'react';
import {
  buildSceneFingerprint,
  draftOfScene,
  type ExcalidrawScenePayload,
} from './excalidrawScene';

/** Saves once the player pauses, never while a stroke is drawn: serialising is slow (#1789). */
const SAVE_DELAY_MS = 500;

/**
 * Tells when to keep the drawing on the canvas as a draft: after a pause, when the page is hidden
 * and when the canvas goes away. `onDraft` gets `null` once there is nothing left to keep.
 */
export function useDraftSaver(
  sceneRef: RefObject<ExcalidrawScenePayload>,
  onDraft?: (canvasData: string | null) => void,
) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const savedFingerprint = useRef<string | null>(null);
  /** This canvas showed or saved something, so an empty scene means it was cleared. */
  const hadDrawing = useRef(false);
  const sent = useRef(false);
  const mounted = useRef(true);
  const onDraftRef = useRef(onDraft);
  useEffect(() => {
    onDraftRef.current = onDraft;
  }, [onDraft]);

  const flush = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    // Excalidraw reports a change for every selected tool or moved view, too.
    const scene = sceneRef.current;
    const fingerprint = `${buildSceneFingerprint(scene)}|${scene.appState.viewBackgroundColor}`;
    if (fingerprint === savedFingerprint.current) return;
    savedFingerprint.current = fingerprint;
    const canvasData = draftOfScene(scene);
    // Nothing drawn yet: a draft that could not be read in time must survive the empty canvas.
    if (canvasData === null && !hadDrawing.current) return;
    hadDrawing.current = true;
    onDraftRef.current?.(canvasData);
  }, [sceneRef]);

  /** The scene may have changed. */
  const schedule = useCallback(() => {
    if (!onDraftRef.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  }, [flush]);

  /**
   * The drawing was taken. Its draft goes with the canvas: while that still shows, the turn has not
   * moved on. Not for a drawing that was only handed to a room (`keepSentDraft`).
   */
  const markSent = useCallback(() => {
    sent.current = true;
    if (!mounted.current) onDraftRef.current?.(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    hadDrawing.current ||= sceneRef.current.elements.length > 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      mounted.current = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      if (!sent.current) {
        flush();
        return;
      }
      clearTimeout(timer.current);
      timer.current = undefined;
      onDraftRef.current?.(null);
    };
  }, [flush, sceneRef]);

  return { schedule, flush, markSent };
}
