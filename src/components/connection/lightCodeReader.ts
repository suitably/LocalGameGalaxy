/**
 * Reads light QR codes on a dark ground, which html5-qrcode does not know: takes pictures from the
 * running camera, inverts them and decodes those [ID: LIB-LIGHT-CODE-READER]
 */
import { Html5Qrcode } from 'html5-qrcode';

/** Pause between two pictures; every one is decoded on the main thread. */
const PAUSE_MS = 300;
const MAX_SIDE = 640;
/**
 * `scanFile` never releases the object URL it makes for a picture, so every picture stays in memory
 * until the page closes: a camera picture is about 600 kB as PNG and a fraction of that as JPEG.
 */
const PICTURE_TYPE = 'image/jpeg';
const PICTURE_QUALITY = 0.8;

/** The middle square of the picture, where the viewfinder is, with inverted colours. */
function invertedPicture(video: HTMLVideoElement): Promise<Blob | null> {
  const side = Math.min(video.videoWidth, video.videoHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(side, MAX_SIDE);
  const context = canvas.getContext('2d');
  if (!side || !context) return Promise.resolve(null);
  const { width } = canvas;
  const left = (video.videoWidth - side) / 2;
  const top = (video.videoHeight - side) / 2;
  context.drawImage(video, left, top, side, side, 0, 0, width, width);
  // White minus the picture; `context.filter` is missing in Safari.
  context.globalCompositeOperation = 'difference';
  context.fillStyle = 'white';
  context.fillRect(0, 0, width, width);
  return new Promise((resolve) => canvas.toBlob(resolve, PICTURE_TYPE, PICTURE_QUALITY));
}

/**
 * Starts reading from the camera picture inside `viewfinder`; `elementId` is an empty, hidden
 * element for the decoder. Returns the function that stops it.
 */
export function readLightCodes(
  viewfinder: HTMLElement,
  elementId: string,
  onScan: (decodedText: string) => void,
): () => void {
  const reader = new Html5Qrcode(elementId);
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;

  const readOnce = async () => {
    const video = viewfinder.querySelector('video');
    const picture = video && (await invertedPicture(video));
    if (picture && !stopped) {
      try {
        const file = new File([picture], 'camera.jpg', { type: picture.type });
        const text = await reader.scanFile(file, false);
        if (!stopped) onScan(text);
      } catch {
        // no code in this picture
      }
    }
    if (!stopped) timer = setTimeout(() => void readOnce(), PAUSE_MS);
  };
  void readOnce();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
