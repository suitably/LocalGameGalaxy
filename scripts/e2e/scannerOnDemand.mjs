/**
 * Smoke step: the QR scanner library (366 KB) is loaded when somebody scans, not with the pages that
 * offer it (#2594), and scanning still works offline. Runs on the build because only the bundler
 * decides which file a library lands in. The camera is a stand-in; no code is read here.
 */
import { readdirSync, readFileSync } from 'node:fs';

const ASSETS = new URL('../../dist/assets/', import.meta.url);
/** The hub and pages that offer a scan or show a code, each with a button that says it is there. */
const PAGES = {
  '/': 'Join a room',
  '/party': "Scan guest's code",
  '/games/kniffel': /Roll/,
  '/games/melodiq': 'Open local folder',
  '/games/tunetrace': 'Scan card',
};
const ANSWER_MS = 15_000;

/** A picture that moves, as `getUserMedia` of a phone would give it. */
const fakeCamera = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const context = canvas.getContext('2d');
    setInterval(() => context.fillRect(0, 0, 320, 320), 50);
    return canvas.captureStream(20);
  };
};

async function scanFromHub(page) {
  await page.getByRole('button', { name: 'Join a room' }).first().click();
  await page.getByRole('button', { name: 'Scan QR code' }).click();
  return page
    .waitForFunction(
      () => document.querySelector('#qr-scanner-reader video')?.videoWidth > 0,
      null,
      {
        timeout: ANSWER_MS,
      },
    )
    .then(
      () => true,
      () => false,
    );
}

/** The files of the build with the library in them, found by content: a shared file has another name. */
const scannerFiles = () =>
  readdirSync(ASSETS)
    .filter((name) => name.endsWith('.js'))
    .filter((name) => readFileSync(new URL(name, ASSETS), 'utf8').includes('Html5Qrcode'))
    .map((name) => `/assets/${name}`);

/**
 * Waits until the page asks for no more files of the build. Not `networkidle`: without a server
 * Melodiq asks for one again and again, so the network may never be idle.
 */
async function filesSettled(page, loaded) {
  const files = () => loaded.filter((path) => path.startsWith('/assets/')).length;
  let before;
  do {
    before = files();
    await page.waitForTimeout(500);
  } while (files() > before);
}

/** A page whose requests all reach `loaded`: the service worker would fetch every file ahead. */
async function checkOnDemand(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' });
  await context.addInitScript(fakeCamera);
  const page = await context.newPage();
  const loaded = [];
  page.on('request', (request) => loaded.push(new URL(request.url()).pathname));
  const scanner = scannerFiles();
  const scannerLoaded = () => loaded.some((path) => scanner.includes(path));

  for (const [path, button] of Object.entries(PAGES)) {
    loaded.length = 0;
    await page.goto(`${urlBase}${path}`);
    await page.getByRole('button', { name: button }).first().waitFor({ timeout: ANSWER_MS });
    await filesSettled(page, loaded);
    record(`scanner: not loaded with ${path}`, !scannerLoaded());
  }

  loaded.length = 0;
  await page.goto(urlBase);
  const shown = await scanFromHub(page);
  record('scanner: loaded for a scan, the camera picture shows', shown && scannerLoaded());
  await context.close();
}

async function checkOffline(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US' });
  await context.addInitScript(fakeCamera);
  const page = await context.newPage();
  await page.goto(urlBase);
  // `ready` resolves with an active worker, so the precache is complete.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  record('scanner: the first scan works offline', await scanFromHub(page));
  await context.close();
}

export async function checkScannerOnDemand(browser, urlBase, record) {
  await checkOnDemand(browser, urlBase, record);
  await checkOffline(browser, urlBase, record);
}
