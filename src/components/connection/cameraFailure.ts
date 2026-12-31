/** Why the QR scanner's camera did not open: not allowed, none on this device, or anything else. */
export type CameraFailure = 'denied' | 'missing' | 'failed';

/**
 * Reads the error of `Html5Qrcode.start()`. It rejects with a string that holds the browser's
 * error name and text; only the name is the same in every browser.
 */
export const cameraFailureOf = (error: unknown): CameraFailure => {
  const text = String(error);
  if (text.includes('NotAllowedError')) return 'denied';
  if (/NotFoundError|OverconstrainedError/.test(text)) return 'missing';
  return 'failed';
};
