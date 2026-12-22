/** Downward drag on a bottom sheet's handle that closes the sheet, in CSS pixels. */
export const SHEET_DISMISS_DISTANCE = 48;

/** True when a pointer that went down at `startY` and up at `endY` pulled the sheet down far enough. */
export const isDismissDrag = (startY: number | null, endY: number): boolean =>
  startY !== null && endY - startY >= SHEET_DISMISS_DISTANCE;
