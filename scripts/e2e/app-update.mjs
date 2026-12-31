#!/usr/bin/env node
/**
 * A new build while the app is open (#1456), with the real service worker. Not part of the CI gates.
 *
 *   npm run build && npm run e2e:app-update
 *
 * Serves `dist/` (or `DIST=<folder>`) and "deploys" by changing `index.html` and its revision in
 * `sw.js`, so the browser installs a second worker for a page it can tell apart.
 */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.resolve(ROOT, process.env.DIST ?? 'dist');
const TIMEOUT = 20_000;
/** Longer than the worker needs to take over and reload the page. */
const QUIET_MS = 4_000;
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
};

let failed = 0;
function record(name, ok) {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
}

/** One site per scenario, so each deploys on its own. */
async function startSite() {
  let deployed = false;
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    let file = path.join(DIST, path.normalize(pathname));
    if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    let body = readFileSync(file);
    const name = path.relative(DIST, file);
    if (deployed && name === 'index.html') {
      body = body.toString().replace('<head>', '<head><meta name="build" content="2">');
    }
    if (deployed && name === 'sw.js') {
      body = body.toString().replace(/(url:"index\.html",revision:")[^"]+/, '$1second-build');
    }
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://localhost:${server.address().port}`,
    deploy: () => (deployed = true),
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

const isNewBuild = (page) =>
  page.evaluate(() => document.querySelector('meta[name="build"]') !== null);
const loadsNewBuild = (page) =>
  page
    .waitForFunction(() => document.querySelector('meta[name="build"]'), null, { timeout: TIMEOUT })
    .then(
      () => true,
      () => false,
    );
const shows = (locator) =>
  locator.waitFor({ timeout: TIMEOUT }).then(
    () => true,
    () => false,
  );
/** The button of the toast, not the one in Settings → About. */
const question = (page) =>
  page.locator('.MuiSnackbar-root').getByRole('button', { name: 'Reload' });
const toastShows = (page) => shows(question(page));
/** Moves on inside the app, without loading the page. */
const goTo = (page, route) =>
  page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, route);
/** What the browser does by itself when the app is opened. */
const lookForUpdate = (page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
  });

async function scenario(browser, run) {
  const site = await startSite();
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem('lgg_language', 'en'));
  /** A page on `route` that the first build's worker controls. */
  const open = async (route) => {
    const page = await context.newPage();
    await page.goto(`${site.url}${route}`);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.locator('header').first().waitFor({ timeout: TIMEOUT });
    return page;
  };
  try {
    await run(open, site);
  } finally {
    await context.close();
    site.stop();
  }
}

const SCENARIOS = [
  async (open, site) => {
    const page = await open('/games/kniffel');
    site.deploy();
    await lookForUpdate(page);
    await page.waitForFunction(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.waiting;
    });
    await page.waitForTimeout(QUIET_MS);
    record('game: nothing is asked', (await question(page).count()) === 0);
    record('game: the page is not reloaded', !(await isNewBuild(page)));
    await goTo(page, '/');
    record('game: back on the hub a toast asks', await toastShows(page));
    record('game: back on the hub the page is not reloaded either', !(await isNewBuild(page)));
    await goTo(page, '/games/kniffel');
    const gone = question(page).waitFor({ state: 'detached', timeout: TIMEOUT });
    record(
      'game: the toast of the hub makes way',
      await gone.then(
        () => true,
        () => false,
      ),
    );
  },
  async (open, site) => {
    const page = await open('/');
    site.deploy();
    await lookForUpdate(page);
    record('hub: a toast asks', await toastShows(page));
    if (process.env.SHOTS) {
      await page.screenshot({ path: path.join(process.env.SHOTS, 'app-update-toast.png') });
    }
    await page.waitForTimeout(QUIET_MS);
    record('hub: the page is not reloaded by itself', !(await isNewBuild(page)));
    await page.reload();
    record('hub: it asks again after a reload by the browser', await toastShows(page));
    await page.getByRole('button', { name: 'Reload' }).click();
    record('hub: Reload loads the new build', await loadsNewBuild(page));
  },
  async (open, site) => {
    const page = await open('/settings/about');
    const button = page.getByRole('button', { name: 'Check for updates' });
    await button.click();
    const newest = page.getByText('You already have the newest version.').first();
    record('settings: says that there is no new build', await shows(newest));
    if (process.env.SHOTS) {
      await page.screenshot({ path: path.join(process.env.SHOTS, 'app-update-settings.png') });
    }
    site.deploy();
    await button.click();
    const card = page
      .locator('#settings-section-app-version')
      .getByRole('button', { name: 'Reload' });
    const offered = await shows(card);
    record('settings: the button offers the new build', offered && !(await isNewBuild(page)));
    if (process.env.SHOTS) {
      await page.screenshot({ path: path.join(process.env.SHOTS, 'app-update-offer.png') });
    }
    if (offered) await card.click();
    record('settings: Reload loads the new build', await loadsNewBuild(page));
    site.stop();
    await button.click();
    const failure = page.getByText('The new version could not be loaded.').first();
    record('settings: says that it could not look', await shows(failure));
  },
  async (open, site) => {
    const game = await open('/games/kniffel');
    const hub = await open('/');
    site.deploy();
    await lookForUpdate(hub);
    await hub.getByRole('button', { name: 'Reload' }).click();
    record('two tabs: the hub loads the new build', await loadsNewBuild(hub));
    await game.waitForTimeout(QUIET_MS);
    record('two tabs: the game in the other tab is not reloaded', !(await isNewBuild(game)));
  },
];

const { chromium } = require('playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const runs = await Promise.allSettled(SCENARIOS.map((run) => scenario(browser, run)));
  for (const { reason } of runs) if (reason) record(`scenario ends: ${reason.message}`, false);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
