#!/usr/bin/env node
/**
 * The built app with the response headers of `public/_headers` (#1395). Not part of the CI gates.
 *
 *   npm run build && npm run e2e:csp
 *
 * Opens the pages and uses the features that load code, workers or media in their own way; any
 * violation of the policy fails. YouTube is answered locally, so this shows that the policy lets
 * its script and frame through, not that a video plays.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveDist } from './lib/serve-dist.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TIMEOUT = 20_000;
/** Time for a page to load its late parts. */
const SETTLE_MS = 2_000;
const PAGES = [
  '/',
  '/party',
  '/settings',
  '/settings/connectivity',
  '/privacy.html',
  ...['cards', 'darts', 'drawpot', 'garticphone', 'guessart', 'imposter', 'kniffel', 'knister'],
  ...['melodiq', 'melodiq-notes', 'qwixx', 'storyteller', 'sudoku', 'tabletop', 'tunetrace'],
  ...['werewolf', 'whisperword', 'wordle'],
].map((page) => (page.startsWith('/') ? page : `/games/${page}`));

let failed = 0;
function record(name, ok, note = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? ` - ${note}` : ''}`);
}

/** The headers of the `/*` block. */
function siteHeaders() {
  const lines = readFileSync(path.join(ROOT, 'public/_headers'), 'utf8').split('\n');
  const block = lines.slice(lines.indexOf('/*') + 1);
  const end = block.findIndex((line) => !line.startsWith('  '));
  return Object.fromEntries(
    block.slice(0, end < 0 ? undefined : end).map((line) => {
      const at = line.indexOf(':');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }),
  );
}

/** Excalidraw names esm.sh as the second source of each font; ours come from this host (#645). */
const isWanted = (text) => text.includes("Loading the font 'https://esm.sh/");

const inTime = (work) =>
  Promise.race([
    work,
    new Promise((_, reject) => setTimeout(() => reject(new Error('no answer in time')), TIMEOUT)),
  ]);

/** A browser context of its own; `check` gets its page and must not cause a violation. */
async function scenario(browser, name, check) {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem('lgg_language', 'en'));
  const violations = new Set();
  // Workers report theirs to the console only
  context.on('console', (message) => {
    const text = message.text();
    if (/content security policy/i.test(text) && !isWanted(text)) violations.add(text);
  });
  try {
    const ok = await inTime(check(await context.newPage(), context));
    record(name, ok !== false && violations.size === 0, [...violations].join(' | ').slice(0, 400));
  } catch (error) {
    record(name, false, [error.message.split('\n')[0], ...violations].join(' | ').slice(0, 400));
  } finally {
    await context.close();
  }
}

/** Runs in the page: what the Lua worker of imported tables answers to a table with a script. */
async function startLuaWorker() {
  const files = await (await fetch('/sw.js')).text();
  const [file] = /assets\/luaWorker-[\w-]+\.js/.exec(files) ?? [];
  if (!file) return ['no luaWorker in the build'];
  const worker = new Worker(`/${file}`, { type: 'module' });
  const game = await (await fetch('/games/tabletop/checkers.json')).json();
  game.scripts = { global: { lua: 'print("hello")' }, objects: {} };
  return new Promise((resolve) => {
    const answers = [];
    worker.onmessage = ({ data }) => {
      answers.push(data);
      if (data.t === 'done' || data.t === 'failed') resolve(answers);
    };
    worker.onerror = (event) => resolve([event.message || 'worker error']);
    worker.postMessage({ t: 'start', game, seed: 1 });
  });
}

/** Runs in the page: a recording made and played back through a `blob:` URL. */
async function recordAndPlay() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  await new Promise((resolve) => setTimeout(resolve, 500));
  recorder.stop();
  await stopped;
  const audio = new Audio(URL.createObjectURL(new Blob(chunks)));
  return new Promise((resolve) => {
    audio.oncanplay = () => resolve(true);
    audio.onerror = () => resolve(false);
  });
}

/** Runs in the page: the two ways YouTube comes in (`youtubeApi.ts`, `YouTubeBackgroundPlayer`). */
async function loadYouTube() {
  const loaded = (element, src) =>
    new Promise((resolve) => {
      element.onload = () => resolve(true);
      element.onerror = () => resolve(false);
      element.src = src;
      document.body.append(element);
    });
  return (
    (await loaded(document.createElement('script'), 'https://www.youtube.com/iframe_api')) &&
    (await loaded(document.createElement('iframe'), 'https://www.youtube-nocookie.com/embed/x'))
  );
}

const FOREIGN_PAGE = '<img src="https://foreign.example/x.png">';

/** What Excalidraw puts on the clipboard for `elements`, side by side. */
const copiedElements = (elements) =>
  JSON.stringify({
    type: 'excalidraw/clipboard',
    elements: elements.map((element, index) => ({
      ...{ id: `e${index}`, x: index * 320, y: 0, width: 300, height: 200, angle: 0, opacity: 100 },
      ...{ strokeColor: '#1e1e1e', strokeWidth: 2, groupIds: [], version: 1, versionNonce: 1 },
      ...element,
    })),
  });

async function pasteOnCanvas(page, { x, y, width, height }, text) {
  await page.keyboard.press('v');
  await page.mouse.click(x + width / 2, y + height / 2);
  const picture = () => page.locator('canvas.static').evaluate((c) => c.toDataURL());
  const before = await picture();
  await page.evaluate((copied) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', copied);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  }, text);
  await page.waitForTimeout(1_000);
  // A frame lies above the canvas, whose picture stays the same
  const framed = (await page.locator('iframe').count()) > 0;
  if (!framed && (await picture()) === before) throw new Error('nothing was pasted');
}

/** Hands the drawing over; the guesser's screen shows it on the same device. */
async function showToGuesser(page) {
  await page.getByRole('button', { name: 'Done drawing' }).click();
  await page.getByPlaceholder('What was drawn?').waitFor({ timeout: TIMEOUT });
  await page.locator('canvas.static').waitFor({ timeout: TIMEOUT });
  await page.waitForTimeout(SETTLE_MS);
}

/** Answers the hosts that embeds name, and lists the requests to them. */
async function watchForeign(context) {
  const urls = [];
  await context.route(
    /^https:\/\/([\w-]+\.)*(youtube\.com|youtu\.be|foreign\.example)\//,
    (route) => {
      urls.push(route.request().url());
      return route.fulfill({ contentType: 'text/html', body: '<p>video</p>' });
    },
  );
  return urls;
}

function scenarios(site) {
  const open = async (page, route) => {
    await page.goto(`${site.url}${route}`);
    await page.waitForTimeout(SETTLE_MS);
  };
  const openCanvas = async (page) => {
    await open(page, '/games/guessart');
    for (const name of ['Start game', 'Animals', 'Dog']) {
      await page.getByRole('button', { name }).first().click();
    }
    const canvas = page.locator('canvas.interactive');
    await canvas.waitFor({ timeout: TIMEOUT });
    await page.waitForTimeout(SETTLE_MS);
    return canvas.boundingBox();
  };
  return [
    ...PAGES.map((route) => [
      `page ${route}`,
      async (page) => {
        await open(page, route);
        await page.waitForFunction(() => document.body.innerText.length > 40);
      },
    ]),
    [
      'service worker: installs, and the app runs from its cache',
      async (page) => {
        await open(page, '/');
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
        await page.context().setOffline(true);
        await open(page, '/games/kniffel');
        return page.locator('header').first().isVisible();
      },
    ],
    [
      'drawing: a line on the GuessArt canvas, with the fonts of this host',
      async (page) => {
        const { x, y, width, height } = await openCanvas(page);
        const picture = () => page.locator('canvas.static').evaluate((c) => c.toDataURL());
        const empty = await picture();
        await page.mouse.move(x + width * 0.4, y + height * 0.4);
        await page.mouse.down();
        await page.mouse.move(x + width * 0.6, y + height * 0.6, { steps: 10 });
        await page.mouse.up();
        await page.waitForTimeout(500);
        const fonts = await page.evaluate(async () => {
          const faces = await document.fonts.load('16px Excalifont', 'Aa');
          return faces.length > 0 && faces.every(({ status }) => status === 'loaded');
        });
        return fonts && (await picture()) !== empty;
      },
    ],
    [
      'drawing: a pasted link stays text, for the guesser too (#2142)',
      async (page, context) => {
        const contacted = await watchForeign(context);
        await pasteOnCanvas(page, await openCanvas(page), 'https://youtu.be/dQw4w9WgXcQ');
        const drawn = await page.locator('iframe').count();
        await showToGuesser(page);
        return drawn + (await page.locator('iframe').count()) + contacted.length === 0;
      },
    ],
    [
      'drawing: embeds already in it load nothing for the guesser (#2142)',
      async (page, context) => {
        const contacted = await watchForeign(context);
        const embeds = [
          { type: 'embeddable', link: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
          {
            type: 'iframe',
            customData: { generationData: { status: 'done', html: FOREIGN_PAGE } },
          },
        ];
        await pasteOnCanvas(page, await openCanvas(page), copiedElements(embeds));
        // The canvas of who pastes the second one does show it
        contacted.length = 0;
        await showToGuesser(page);
        return (await page.locator('iframe').count()) + contacted.length === 0;
      },
    ],
    [
      'imported table: the Lua worker starts its WebAssembly',
      async (page) => {
        await open(page, '/games/tabletop');
        const answers = await page.evaluate(startLuaWorker);
        if (!answers.some(({ text }) => text === 'hello')) throw new Error(JSON.stringify(answers));
      },
    ],
    [
      'QR scanner: shows the camera',
      async (page) => {
        await open(page, '/party');
        await page.getByRole('button', { name: "Scan guest's code" }).click();
        const video = page.locator('video');
        await video.waitFor({ timeout: TIMEOUT });
        await page.waitForTimeout(SETTLE_MS);
        return video.evaluate((element) => element.videoWidth > 0 && !element.paused);
      },
    ],
    [
      'recording: made and played back',
      async (page) => {
        await open(page, '/games/melodiq-notes');
        return page.evaluate(recordAndPlay);
      },
    ],
    [
      'YouTube: script and frame are let through',
      async (page, context) => {
        await context.route(/youtube/, (route) =>
          route.request().resourceType() === 'script'
            ? route.fulfill({ contentType: 'text/javascript', body: '' })
            : route.fulfill({ contentType: 'text/html', body: '<p>video</p>' }),
        );
        await open(page, '/games/melodiq');
        return page.evaluate(loadYouTube);
      },
    ],
  ];
}

/** Whether a page of another origin can show `target` in a frame. */
async function canFrame(browser, target) {
  const foreign = await serveDist({ edit: () => `<iframe src="${target}/settings"></iframe>` });
  const page = await browser.newPage();
  await page.goto(foreign.url.replace('localhost', '127.0.0.1'));
  await page.waitForTimeout(SETTLE_MS);
  const frame = page.frames().find((one) => one.parentFrame());
  const shown = await frame.evaluate(() => document.querySelector('#root')?.childElementCount > 0);
  await page.close();
  foreign.stop();
  return shown;
}

/** The two things the policy must refuse. */
async function refusals(browser, site) {
  const open = await serveDist();
  // Without the headers it has to work, or the refusal below would show nothing
  const [framedWithout, framed] = [
    await canFrame(browser, open.url),
    await canFrame(browser, site.url),
  ];
  open.stop();
  record('refused: the app in a frame of another page', framedWithout && !framed);

  const page = await browser.newPage();
  await page.goto(site.url);
  const ran = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.body.append(script);
    return Boolean(window.injected);
  });
  record('refused: an injected inline script', !ran);
  await page.close();
}

const { chromium } = require('playwright');
const site = await serveDist({ headers: siteHeaders() });
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
try {
  const waiting = scenarios(site);
  const next = async () => {
    for (let one = waiting.shift(); one; one = waiting.shift()) await scenario(browser, ...one);
  };
  await Promise.all(Array.from({ length: 4 }, next));
  await refusals(browser, site);
} finally {
  await browser.close();
  site.stop();
}
process.exit(failed ? 1 : 0);
