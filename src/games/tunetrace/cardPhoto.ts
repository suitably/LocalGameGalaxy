/**
 * Reads the photo of a card with Tesseract, on this device [ID: GAME-TUNETRACE-CARD-PHOTO]
 *
 * The library and its language data (about 7 MB) come from our own site, and only when a photo is
 * read. The photo goes nowhere. Measured in docs/reports/2026-12-31-tunetrace-card-ocr.md.
 */
import type { Worker } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import {
  bestCardText,
  findTextArea,
  isComplete,
  readCardText,
  type CardText,
  type ReadLine,
} from './logic/cardText';
import { evenLight } from './logic/evenLight';

/** Letters with accents are only read when a language that has them is loaded. */
const LANGUAGES = ['eng', 'deu', 'fra'];
/** Where `vite.config.ts` puts their data. */
const LANGUAGE_FILES = '/tesseract/4.0.0_best_int';
/** Longer side of the whole photo, and the side of the square with the text, in pixels. */
const PHOTO_SIZE = 1200;
const TEXT_SIZE = 900;
/** Tesseract's page modes: text anywhere on the photo, and a page with columns and lines. */
const ANYWHERE = '11';
const PAGE = '3';
/** How it parts text from its ground; each one reads some cards the other does not. */
const SAUVOLA = '2';
const OTSU = '0';

async function startWorker(): Promise<Worker> {
  const { createWorker, OEM } = (await import('tesseract.js')).default;
  const ownAddress = (path: string) => new URL(path, location.href).href;
  return new Promise((resolve, reject) => {
    createWorker(LANGUAGES, OEM.LSTM_ONLY, {
      workerPath: ownAddress(workerPath),
      corePath: ownAddress(corePath),
      langPath: ownAddress(LANGUAGE_FILES),
      // They are compressed, which the library sees; this only leaves `.gz` out of their address.
      gzip: false,
      // The policy of our site allows a worker from our own address, and the browser keeps the files.
      workerBlobURL: false,
      cacheMethod: 'none',
      // The only sign of language data that cannot be loaded: the promise then stays open.
      errorHandler: reject,
    }).then(resolve, reject);
  });
}

type Draw = (context: CanvasRenderingContext2D) => void;

function prepare(width: number, height: number, draw: Draw): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  draw(context);
  const image = context.getImageData(0, 0, width, height);
  evenLight(image.data, width, height);
  context.putImageData(image, 0, 0);
  return canvas;
}

async function readLines(
  worker: Worker,
  image: HTMLCanvasElement,
  mode: string,
  threshold: string,
): Promise<ReadLine[]> {
  await worker.setParameters({
    tessedit_pageseg_mode: mode as Tesseract.PSM,
    thresholding_method: threshold,
  } as Partial<Tesseract.WorkerParams>);
  const { data } = await worker.recognize(image, {}, { blocks: true, text: false });
  return (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap(({ lines }) => lines));
}

/** One reading of the whole photo, and one of the part with the text. */
async function readTwice(
  worker: Worker,
  photo: ImageBitmap,
  threshold: string,
): Promise<CardText[]> {
  const scale = Math.min(1, PHOTO_SIZE / Math.max(photo.width, photo.height));
  const width = Math.round(photo.width * scale);
  const height = Math.round(photo.height * scale);
  const whole = prepare(width, height, (context) => context.drawImage(photo, 0, 0, width, height));
  const lines = await readLines(worker, whole, ANYWHERE, threshold);
  const area = findTextArea(lines);
  if (!area) return [readCardText(lines)];
  const part = prepare(TEXT_SIZE, TEXT_SIZE, (context) => {
    context.translate(TEXT_SIZE / 2, TEXT_SIZE / 2);
    context.rotate(-area.angle);
    context.scale((TEXT_SIZE / area.size) * scale, (TEXT_SIZE / area.size) * scale);
    context.drawImage(photo, -area.x / scale, -area.y / scale);
  });
  return [readCardText(await readLines(worker, part, PAGE, threshold)), readCardText(lines)];
}

async function readCard(worker: Worker, photo: ImageBitmap): Promise<CardText> {
  const readings = await readTwice(worker, photo, SAUVOLA);
  if (!isComplete(bestCardText(readings))) {
    readings.push(...(await readTwice(worker, photo, OTSU)));
  }
  return bestCardText(readings);
}

/** Rejects when the file is no picture, the library cannot be loaded or `signal` stops it. */
export async function readCardPhoto(file: Blob, signal: AbortSignal): Promise<CardText> {
  const photo = await createImageBitmap(file);
  const starting = startWorker();
  // A terminated worker never answers, so stopping needs an answer of its own.
  const stopped = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  try {
    return await Promise.race([starting.then((worker) => readCard(worker, photo)), stopped]);
  } finally {
    void starting.then(
      (worker) => worker.terminate(),
      () => {},
    );
    photo.close();
  }
}
