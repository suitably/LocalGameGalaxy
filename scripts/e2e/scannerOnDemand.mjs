/**
 * Smoke step: the QR scanner library (366 KB) is loaded when somebody scans, not with the pages that
 * offer it (#2594), and scanning still works offline. Runs on the build because only the bundler
 * decides which file a library lands in. The camera is a stand-in; no code is read here.
 */
const SCANNER_FILE = /\/assets\/qrCamera-[^/]*\.js$/;
/** The hub and pages that offer a scan or show a code. */
const PAGES = ['/', '/party', '/games/kniffel', '/games/melodiq', '/games/tunetrace'];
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

/** A page whose requests all reach `loaded`: the service worker would fetch every file ahead. */
async function checkOnDemand(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' });
  await context.addInitScript(fakeCamera);
  const page = await context.newPage();
  const loaded = [];
  page.on('request', (request) => loaded.push(new URL(request.url()).pathname));
  const scannerLoaded = () => loaded.some((path) => SCANNER_FILE.test(path));

  for (const path of PAGES) {
    loaded.length = 0;
    await page.goto(`${urlBase}${path}`, { waitUntil: 'networkidle' });
    record(`scanner: not loaded with ${path}`, loaded.length > 0 && !scannerLoaded());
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
