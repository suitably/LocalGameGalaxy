#!/usr/bin/env node
/**
 * The facts behind ADR-0016 (one web origin) in a real browser. CI job `e2e-smoke`.
 *
 *   npm run build && (cd server && npm ci && npm run build)
 *   npm run e2e:offline-host
 *
 * 1. Once the app was opened, its host needs no internet: with the web host gone, the pairing link
 *    of the host app opens from the service worker's cache, pairs, games load, and one can draw
 *    (`offlineDrawing.mjs`).
 * 2. A page on http://<LAN-IP> has no service worker, microphone or WebCrypto.
 *
 * The "hosted" origin is `vite preview` on localhost, so this says nothing about how a browser
 * treats requests from the public https site to `http://localhost` (Local Network Access).
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cacheCanvasFont, checkOfflineDrawing } from './offlineDrawing.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WEB_PORT = 4973;
const SERVER_PORT = 3979;
const WEB = `http://localhost:${WEB_PORT}`;
const SERVER = `http://localhost:${SERVER_PORT}`;
const TOKEN = randomBytes(24).toString('hex');
const TIMEOUT = 30_000;

const children = [];
const output = [];
let failed = 0;

function record(name, ok, note = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? ` - ${note}` : ''}`);
}

function start(label, args, options) {
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => output.push(`[${label}] ${chunk}`));
  }
  children.push(child);
  return child;
}

/** Ends a child and waits until it is gone: the server still writes to its folders while it stops. */
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const gone = once(child, 'exit');
  child.kill();
  const timer = setTimeout(() => child.kill('SIGKILL'), 10_000);
  await gone;
  clearTimeout(timer);
}

const answers = (url) =>
  fetch(url).then(
    () => true,
    () => false,
  );

async function waitFor(url, wanted) {
  const end = Date.now() + TIMEOUT;
  while ((await answers(url)) !== wanted) {
    if (Date.now() > end) throw new Error(`${url} ${wanted ? 'did not start' : 'did not stop'}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

const lanAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((entry) => entry && entry.family === 'IPv4' && !entry.internal)?.address;

/** Runs in the page: what the browser offers on this origin. */
async function capabilities() {
  const channelOpens = async () => {
    if (typeof RTCPeerConnection === 'undefined') return false;
    const [a, b] = [new RTCPeerConnection(), new RTCPeerConnection()];
    a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
    b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
    const channel = a.createDataChannel('probe');
    const opened = new Promise((resolve) => {
      channel.onopen = () => resolve(true);
      setTimeout(() => resolve(false), 10_000);
    });
    await a.setLocalDescription(await a.createOffer());
    await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription(await b.createAnswer());
    await a.setRemoteDescription(b.localDescription);
    return opened;
  };
  return {
    secureContext: window.isSecureContext,
    serviceWorker: 'serviceWorker' in navigator,
    microphone: Boolean(navigator.mediaDevices?.getUserMedia),
    webCrypto: Boolean(window.crypto.subtle),
    dataChannel: await channelOpens(),
  };
}

async function lanScenario(browser) {
  const address = lanAddress();
  if (!address) return record('LAN page: this machine has a LAN IPv4 address', false);
  const page = await browser.newPage();
  await page.goto(`http://${address}:${WEB_PORT}/`);
  const has = await page.evaluate(capabilities);
  const note = JSON.stringify(has);
  record(
    'LAN page: no secure context, service worker, microphone or WebCrypto',
    !has.secureContext && !has.serviceWorker && !has.microphone && !has.webCrypto,
    note,
  );
  record('LAN page: a WebRTC data channel opens', has.dataChannel);
  await page.close();
}

async function offlineScenario(browser, web) {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem('lgg_language', 'en'));
  const page = await context.newPage();
  await page.goto(WEB);
  // `ready` resolves with an active worker, so the precache is complete.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await cacheCanvasFont(page);
  await page.goto('about:blank');

  web.kill();
  await waitFor(WEB, false);

  const res = await fetch(`${SERVER}/api/pair/code`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  const { code } = await res.json();
  const link = `${WEB}/settings/connectivity?pair=${encodeURIComponent(SERVER)}&code=${code}`;
  await page.goto(link);
  const reachedHub = await page.waitForURL(`${WEB}/`, { timeout: TIMEOUT }).then(
    () => true,
    () => false,
  );
  const key = await page.evaluate(() => localStorage.getItem('melodiq_helper_token'));
  const accepted = await fetch(`${SERVER}/api/status`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  record('web host gone: the pairing link opens and pairs', reachedHub && Boolean(key));
  record('web host gone: the server accepts the stored key', accepted.ok);

  // None of these was opened before, so their chunks come from the precache.
  for (const route of ['/games/kniffel', '/games/melodiq', '/party']) {
    await page.goto(`${WEB}${route}`);
    const shown = await page
      .waitForFunction(() => document.querySelector('header')?.nextElementSibling, null, {
        timeout: TIMEOUT,
      })
      .then(
        () => true,
        () => false,
      );
    await page.waitForTimeout(1500);
    const body = await page.innerText('body');
    if (process.env.SHOTS) {
      await page.screenshot({
        path: path.join(process.env.SHOTS, `${route.replace(/\W/g, '_')}.png`),
      });
    }
    const broken = /something went wrong|failed to fetch/i.test(body);
    record(`web host gone: ${route} loads`, shown && !broken && body.length > 40);
  }
  await checkOfflineDrawing(context, WEB, record);
  await context.close();
}

async function main() {
  const { chromium } = require('playwright');
  const dir = mkdtempSync(path.join(tmpdir(), 'offline-host-e2e-'));
  writeFileSync(path.join(dir, 'config.json'), '{}');
  let browser;
  try {
    for (const url of [WEB, SERVER]) {
      if (await answers(url)) throw new Error(`${url} is in use; stop what runs there`);
    }
    const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
    const args = [vite, 'preview', '--host', '0.0.0.0', '--port', String(WEB_PORT), '--strictPort'];
    const web = start('web', args, { cwd: ROOT });
    start('server', ['dist/index.js'], {
      cwd: path.join(ROOT, 'server'),
      env: {
        ...process.env,
        CONFIG_PATH: path.join(dir, 'config.json'),
        PORT: String(SERVER_PORT),
        PLUGINS: 'relay,melodiq',
        MUSIC_DIR: path.join(dir, 'music'),
        MODELS_DIR: path.join(dir, 'models'),
        SECURITY_TOKEN: TOKEN,
        NO_BROWSER: 'true',
      },
    });
    await Promise.all([waitFor(WEB, true), waitFor(`${SERVER}/health`, true)]);
    browser = await chromium.launch({
      executablePath: process.env.CHROME || undefined,
      args: ['--no-proxy-server', '--host-resolver-rules=MAP * 0.0.0.0, EXCLUDE localhost'],
    });
    await lanScenario(browser);
    await offlineScenario(browser, web);
  } catch (error) {
    record('harness', false, error.message);
    console.log(output.join(''));
  } finally {
    await browser?.close();
    await Promise.all(children.map(stop));
    rmSync(dir, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
}

main();
