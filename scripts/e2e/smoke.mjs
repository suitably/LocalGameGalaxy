#!/usr/bin/env node
/**
 * Smoke test of the production build in a real browser; CI job `e2e-smoke`.
 *
 *   npm run build && npx playwright install chromium && npm run e2e:smoke
 *
 * Serves `dist/` with `vite preview`, checks the hub, plays one move of a local game, then goes
 * offline and loads that game and one never opened before from the service worker's precache.
 * Then it imports a game file with hostile rules text (`importedRules.mjs`), opens the app with slow
 * and with missing texts (`firstVisit.mjs`), moves a finger over the sliders of a settings page
 * (`sliderTouch.mjs`), measures the row that adds a game folder, the tunnel chip and the lists of
 * game and song folders (`gameFolders.mjs`), scrolls and opens the artists of a large song library
 * (`libraryRows.mjs`), opens pages with and without a companion server (`noServer.mjs`), plays with the keyboard only (`keyboardFocus.mjs`),
 * looks for the scores of four darts players on a phone (`dartsScores.mjs`), measures the boards of
 * Sudoku and Word Guess in windows of many sizes (`boardSize.mjs`), looks for the line that says
 * what to do in the card games (`cardTable.mjs`), looks for what is chosen in a contrast theme of
 * the system (`forcedColors.mjs`), asks for the colour scheme of the parts the browser draws
 * (`colorScheme.mjs`), prints the score sheet of Five Dice (`printSheet.mjs`), reads the fonts of
 * what one taps in the games (`gameFonts.mjs`), measures the start screens of the games and the
 * settings (`setupScreens.mjs`), looks for the shadow of the Start bar on setup screens that do and
 * do not go on behind it (`startBarShadow.mjs`), presses the test of a new GitHub token once
 * (`githubToken.mjs`) and looks when the QR scanner is loaded (`scannerOnDemand.mjs`).
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBoardSize } from './boardSize.mjs';
import { checkCardTable } from './cardTable.mjs';
import { checkColorScheme } from './colorScheme.mjs';
import { checkDartsScores } from './dartsScores.mjs';
import { checkFirstVisit } from './firstVisit.mjs';
import { checkForcedColors } from './forcedColors.mjs';
import { checkGameFolders } from './gameFolders.mjs';
import { checkGameFonts } from './gameFonts.mjs';
import { checkGitHubToken } from './githubToken.mjs';
import { checkImportedRules } from './importedRules.mjs';
import { checkKeyboardFocus } from './keyboardFocus.mjs';
import { checkLibraryRows } from './libraryRows.mjs';
import { checkNoServer } from './noServer.mjs';
import { checkPrintSheet } from './printSheet.mjs';
import { checkScannerOnDemand } from './scannerOnDemand.mjs';
import { checkSetupScreens } from './setupScreens.mjs';
import { checkSliderTouch } from './sliderTouch.mjs';
import { checkStartBarShadow } from './startBarShadow.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 4975;
const URL_BASE = `http://localhost:${PORT}`;
const TIMEOUT = 30_000;
/** One tile of every area: a missing one means the catalogue did not reach the hub. */
const TILES = ['Party room', 'Melodiq', 'Game Table', 'Five Dice', 'Sudoku', 'Dart Checker'];

let failed = 0;
function record(name, ok, note = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? ` - ${note}` : ''}`);
}

const answers = () =>
  fetch(URL_BASE).then(
    () => true,
    () => false,
  );

async function startPreview() {
  if (await answers()) throw new Error(`${URL_BASE} is in use; stop what runs there`);
  const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
  const child = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const end = Date.now() + TIMEOUT;
  while (!(await answers())) {
    if (Date.now() > end || child.exitCode !== null) {
      child.kill();
      throw new Error('vite preview did not start');
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return child;
}

const shows = (locator) =>
  locator.waitFor({ timeout: TIMEOUT }).then(
    () => true,
    () => false,
  );

async function smoke(browser) {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const tile = (name) => page.getByRole('heading', { name, exact: true }).first();
  const roll = (count) => page.getByRole('button', { name: new RegExp(`Roll.*${count}/3`) });

  await page.goto(URL_BASE);
  for (const name of TILES) record(`hub: tile "${name}"`, await shows(tile(name)));

  await tile('Five Dice').click();
  await roll(0).click();
  record('game: a roll counts', await shows(roll(1)));

  // `ready` resolves with an active worker, so the precache is complete.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));

  // From a second visit on the worker answers page loads: it must not put the app in place of the file.
  const contact = await context.newPage();
  await contact.goto(`${URL_BASE}/.well-known/security.txt`);
  const securityTxt = await contact.locator('body').innerText();
  const expires = Date.parse(/^Expires: (.+)$/m.exec(securityTxt)?.[1] ?? '');
  record(
    'security.txt: names a contact and has not expired',
    /^Contact: \S+$/m.test(securityTxt) && expires > Date.now(),
  );
  await contact.close();

  await context.setOffline(true);

  await page.reload();
  record('offline: the open game reloads with its roll', await shows(roll(1)));

  await page.goto(`${URL_BASE}/games/sudoku`);
  record(
    'offline: a game not opened before loads',
    await shows(page.getByLabel(/^Row 9, column 9,/)),
  );

  record('no uncaught page errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

async function main() {
  const { chromium } = require('playwright');
  let preview;
  let browser;
  try {
    preview = await startPreview();
    browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
    await smoke(browser);
    await checkImportedRules(browser, URL_BASE, record);
    await checkFirstVisit(browser, URL_BASE, record);
    await checkSliderTouch(browser, URL_BASE, record);
    await checkGameFolders(browser, URL_BASE, record);
    await checkLibraryRows(browser, URL_BASE, record);
    await checkNoServer(browser, URL_BASE, record);
    await checkKeyboardFocus(browser, URL_BASE, record);
    await checkDartsScores(browser, URL_BASE, record);
    await checkBoardSize(browser, URL_BASE, record);
    await checkCardTable(browser, URL_BASE, record);
    await checkForcedColors(browser, URL_BASE, record);
    await checkColorScheme(browser, URL_BASE, record);
    await checkPrintSheet(browser, URL_BASE, record);
    await checkGameFonts(browser, URL_BASE, record);
    await checkSetupScreens(browser, URL_BASE, record);
    await checkStartBarShadow(browser, URL_BASE, record);
    await checkGitHubToken(browser, URL_BASE, record);
    await checkScannerOnDemand(browser, URL_BASE, record);
  } catch (error) {
    record('harness', false, error.message);
  } finally {
    await browser?.close();
    preview?.kill();
  }
  process.exit(failed ? 1 : 0);
}

main();
