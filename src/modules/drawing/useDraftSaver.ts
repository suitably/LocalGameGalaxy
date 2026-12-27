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
    const fingerprint = buildSceneFingerprint(sceneRef.current);
    if (fingerprint === savedFingerprint.current) return;
    savedFingerprint.current = fingerprint;
    onDraftRef.current?.(draftOfScene(sceneRef.current));
  }, [sceneRef]);

  /** The scene may have changed. */
  const schedule = useCallback(() => {
    if (!onDraftRef.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  }, [flush]);

  /**
   * The drawing was handed over. Its draft goes with the canvas: while the canvas still shows, the
   * turn has not moved on, e.g. because the room's host is away, and a reload needs the draft.
   */
  const markSent = useCallback(() => {
    sent.current = true;
    if (!mounted.current) onDraftRef.current?.(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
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
  }, [flush]);

  return { schedule, flush, markSent };
}
