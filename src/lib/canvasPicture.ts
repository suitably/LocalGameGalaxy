/**
 * Help for canvases that draw only when their picture changes [ID: LIB-CANVAS-PICTURE]
 */

/** More canvas pixels per CSS pixel cost drawing time without looking sharper. */
const MAX_DPR = 2;

/** Canvas pixels per CSS pixel on this screen. */
export const canvasDpr = () => Math.min(MAX_DPR, window.devicePixelRatio || 1);

/**
 * Calls `redraw` when a picture that stands still is outdated without a change of its data: a web
 * font finished loading, or the browser dropped the canvas content. Returns the unsubscribe.
 */
export function onPictureLost(canvas: HTMLCanvasElement, redraw: () => void): () => void {
  const fonts = document.fonts as FontFaceSet | undefined;
  fonts?.addEventListener?.('loadingdone', redraw);
  canvas.addEventListener('contextrestored', redraw);
  return () => {
    fonts?.removeEventListener?.('loadingdone', redraw);
    canvas.removeEventListener('contextrestored', redraw);
  };
}
