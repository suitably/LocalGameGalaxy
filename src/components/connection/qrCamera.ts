/**
 * The camera that reads QR codes. Holds `html5-qrcode` (366 KB), so import it only on demand, when
 * somebody scans [ID: LIB-QR-CAMERA]
 */
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';
import { readLightCodes } from './lightCodeReader';

export interface QrCameraOptions {
  /** The element the camera picture is drawn into. */
  elementId: string;
  /** An empty, hidden element: also read light codes on a dark ground. */
  lightCodesElementId?: string;
  onScan: (decodedText: string) => void;
}

/**
 * Turns the camera off if it is on. Asks `getState()`, not `isScanning`: that one only turns true
 * with the first camera picture, later than the camera itself. No `clear()`: `stop()` removes what
 * the scanner drew, while `clear()` would also empty the view of a dialog that was opened again.
 */
const releaseCamera = async (scanner: Html5Qrcode) => {
  if (scanner.getState() === Html5QrcodeScannerState.NOT_STARTED) return;
  try {
    await scanner.stop();
  } catch {
    // already stopping
  }
};

/** Asks for the camera. `started` rejects when it does not open; `close` works at any time. */
export function openQrCamera({ elementId, lightCodesElementId, onScan }: QrCameraOptions): {
  started: Promise<void>;
  close: () => void;
} {
  const scanner = new Html5Qrcode(elementId);
  let closed = false;
  let stopLightCodes = () => {};

  const start = async () => {
    await scanner.start(
      { facingMode: 'environment' }, // prefer back camera
      { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1.0 },
      (decodedText) => {
        if (!closed) onScan(decodedText);
      },
      () => {
        // scan failure – ignore, keep scanning
      },
    );
    if (closed) {
      // Closed while the camera was starting: nobody else can turn it off any more
      void releaseCamera(scanner);
      return;
    }
    const viewfinder = document.getElementById(elementId);
    if (lightCodesElementId && viewfinder) {
      stopLightCodes = readLightCodes(viewfinder, lightCodesElementId, onScan);
    }
  };

  return {
    started: start(),
    close: () => {
      closed = true;
      stopLightCodes();
      void releaseCamera(scanner);
    },
  };
}
