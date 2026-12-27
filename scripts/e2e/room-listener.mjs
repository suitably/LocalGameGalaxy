#!/usr/bin/env node
/**
 * Party rooms over the room listener (ADR-0014 path A, ADR-0015 handover) in real browsers.
 * Not part of the CI gates: it needs Go, a built companion server and starts two of them.
 *
 *   cd server && npm ci && npm run build && cd ..
 *   npm run e2e:room-listener
 *
 * How to run it, what it needs and every environment variable: `scripts/e2e/README.md`.
 * It prints one PASS / FAIL line per check and exits 1 if any check failed.
 */
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// The page must be local: from another origin Chromium's Local Network Access check refuses
// the host page's socket to the listener.
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const SERVERS = [
  { label: 'A', port: 3977, udpPort: 47840 },
  { label: 'B', port: 3978, udpPort: 47841 },
];
const SCENARIOS = (process.env.SCENARIOS || '1,2,3,4,5,6,7,8,9').split(',').map((s) => s.trim());
const TOKEN = randomBytes(24).toString('hex');
const TIMEOUT = 30_000;
// A connection attempt that fails costs 10 s plus backoff before the next one
// (`directClientLink.ts`), so a check that waits for a new connection allows several.
const RECONNECT = 90_000;

const results = [];
const children = [];
const servers = new Map();
const consoleLines = [];
let workDir = '';

/** A device that has just come takes no copy of a game for 5 s (ADR-0017 §4), and some reserve. */
const BACKUP_READY = 7_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = TIMEOUT, step = 300) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* retry */
    }
    if (Date.now() > end) return false;
    await sleep(step);
  }
};

/** Records one check; a failed one ends the scenario, because the next steps build on it. */
class CheckFailed extends Error {}
function record(name, ok, note = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${note ? ` - ${note}` : ''}`);
}
async function check(name, fn, ms = TIMEOUT) {
  const began = Date.now();
  const ok = Boolean(await until(fn, ms));
  const seconds = Math.round((Date.now() - began) / 1000);
  record(name, ok, seconds >= 5 ? `after ${seconds} s` : '');
  if (!ok) throw new CheckFailed(name);
}

const answers = (url) =>
  fetch(url).then(
    () => true,
    () => false,
  );

function start(label, cmd, args, options) {
  const child = spawn(cmd, args, { ...options, stdio: ['pipe', 'pipe', 'pipe'] });
  const log = (chunk) => consoleLines.push(`[${label}] ${chunk.toString().trimEnd()}`);
  child.stdout.on('data', log);
  child.stderr.on('data', log);
  children.push(child);
  return child;
}

function buildListener() {
  if (process.env.LISTENER_BIN) return path.resolve(process.env.LISTENER_BIN);
  const binary = path.join(workDir, 'nexumia-listener');
  execFileSync('go', ['build', '-o', binary, '.'], {
    cwd: path.join(ROOT, 'listener'),
    stdio: 'inherit',
  });
  return binary;
}

async function startServer({ label, port, udpPort }, binary) {
  const url = `http://localhost:${port}`;
  // An already running server has another token and maybe old code.
  if (await answers(url)) throw new Error(`port ${port} is in use; stop what runs there`);
  const dir = path.join(workDir, `server-${label}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ directories: [] }));
  const child = start(`server ${label}`, process.execPath, ['dist/index.js'], {
    cwd: path.join(ROOT, 'server'),
    env: {
      ...process.env,
      CONFIG_PATH: path.join(dir, 'config.json'),
      PORT: String(port),
      PLUGINS: 'relay',
      SECURITY_TOKEN: TOKEN,
      ROOM_LISTENER_BIN: binary,
      ROOM_LISTENER_UDP_PORT: String(udpPort),
      NO_BROWSER: 'true',
    },
  });
  servers.set(label, child);
  const ready = await until(async () => {
    const res = await fetch(`${url}/api/room-listener`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    const body = await res.json();
    return body.available && body.addresses.length > 0;
  });
  if (!ready) {
    throw new Error(`server ${label}: no usable room listener (a LAN IPv4 address is needed)`);
  }
}

async function ensureDevServer() {
  if (await answers(BASE)) return;
  const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
  start('vite', process.execPath, [vite, '--port', new URL(BASE).port, '--strictPort'], {
    cwd: ROOT,
  });
  if (!(await until(() => answers(BASE), 60_000))) throw new Error('dev server did not start');
}

/** One device: its own browser context. `server` is the paired companion server, if any. */
async function device(browser, devices, name, server) {
  const context = await browser.newContext();
  const init = {
    lgg_language: 'en',
    guessart_player_name: name,
    ...(server && {
      melodiq_helper_url: `http://localhost:${server.port}`,
      melodiq_helper_token: TOKEN,
    }),
  };
  await context.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, init);
  const page = await context.newPage();
  page.on('console', (m) => consoleLines.push(`[${name}] ${m.text()}`));
  page.on('pageerror', (e) => consoleLines.push(`[${name}] ${e.message}`));
  const dev = { name, context, page };
  // Registered at once, so a failing scenario has its screenshot and is closed.
  devices.push(dev);
  return dev;
}

const text = (dev) => dev.page.innerText('body');
const shows = (dev, pattern) => async () => pattern.test(await text(dev));
const all =
  (...tests) =>
  async () =>
    (await Promise.all(tests.map((t) => t()))).every(Boolean);
const path_ = (dev) => new URL(dev.page.url()).pathname;
const listsPlayers = (dev, names) => async () => {
  const body = await text(dev);
  return (
    body.includes(`Connected players (${names.length})`) && names.every((n) => body.includes(n))
  );
};
const connectedDirectly = (dev) => shows(dev, /Connected directly to the host/);
const guestCount = (dev, n) => shows(dev, new RegExp(`\\b${n} guests? connected directly`, 'i'));
/** The listener port in the join data a guest remembered, or null. */
const joinedPort = (dev) =>
  dev.page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((k) => k.startsWith('party_direct_join_'));
    return key ? Number(sessionStorage.getItem(key).split(':').at(-2)) : null;
  });

/** The text inside the shown QR code: the `value` prop of `QRCodeSVG`, read from React's fiber. */
const qrText = (dev) =>
  dev.page.evaluate(() => {
    for (const svg of document.querySelectorAll('svg')) {
      const key = Object.keys(svg).find((k) => k.startsWith('__reactFiber$'));
      let fiber = key ? svg[key] : null;
      for (let up = 0; fiber && up < 4; up++, fiber = fiber.return) {
        const value = fiber.memoizedProps?.value;
        if (typeof value === 'string' && value.includes('room=')) return value;
      }
    }
    return null;
  });

/** Shows the QR code (if hidden) and returns its text once it carries listener join data. */
async function inviteText(dev, udpPort) {
  const show = dev.page.getByRole('button', { name: 'Invite', exact: true });
  const hide = dev.page.getByRole('button', { name: 'Hide QR code' });
  // The button's name says whether the code is shown; wait for the lobby to have either.
  await show.or(hide).first().waitFor({ timeout: TIMEOUT });
  if (await show.isVisible()) await show.click();
  return until(async () => {
    const value = await qrText(dev);
    return value && new RegExp(`[#&]wd=[^&]*(:|%3A)${udpPort}(:|%3A)`, 'i').test(value)
      ? value
      : null;
  });
}

/** Opens the app as the host and goes to the party room by the hub's tile. */
async function openRoom(dev) {
  await dev.page.goto(`${BASE}/`);
  await dev.page.getByRole('heading', { name: 'Party room', exact: true }).click();
  await dev.page.waitForURL(/\/party/);
}

async function newRoom(browser, devices, hostName, guestName) {
  const host = await device(browser, devices, hostName, SERVERS[0]);
  await openRoom(host);
  const invite = await inviteText(host, SERVERS[0].udpPort);
  record('the host QR code carries the listener join data (wd=)', Boolean(invite));
  if (!invite) throw new CheckFailed('no invite');
  record('the host QR code carries no two-scan offer', !/[#&]o=/.test(invite));
  const guest = await device(browser, devices, guestName);
  await guest.page.goto(invite);
  return { host, guest, invite };
}

async function lobbyScenario({ host, guest }) {
  const names = [host.name, guest.name];
  await check('lobby: the guest is connected directly to the host', connectedDirectly(guest));
  await check('lobby: the host shows 1 guest connected directly', guestCount(host, 1));
  await check('lobby: the host lists both players', listsPlayers(host, names));
  await check('lobby: the guest lists both players', listsPlayers(guest, names));

  await guest.page.reload();
  await check('guest reload: connected directly again', connectedDirectly(guest), RECONNECT);
  await check('guest reload: the guest lists both players', listsPlayers(guest, names));
  await check('guest reload: the host still counts 1 guest', guestCount(host, 1));

  const bare = guest.page.url().replace(/([#&])wd=[^&]*&?/, '$1');
  await guest.page.goto('about:blank');
  await guest.page.goto(bare);
  await check(
    'guest reload without wd= in the address: connected directly again',
    all(async () => !/[#&]wd=/.test(bare), connectedDirectly(guest)),
    RECONNECT,
  );

  await host.page.reload();
  await inviteText(host, SERVERS[0].udpPort);
  await check(
    'host reload: the host counts 1 guest connected directly',
    guestCount(host, 1),
    RECONNECT,
  );
  await check('host reload: the host lists both players', listsPlayers(host, names));
  await check('host reload: the guest lists both players', listsPlayers(guest, names));
}

/** Knister (Dice Grid): one shared roll, everyone places it on their own sheet. */
async function gameScenario({ host, guest }) {
  const devices = [host, guest];
  await check('game: the guest is connected before the start', connectedDirectly(guest));
  await host.page.getByRole('button', { name: 'Choose game & start' }).click();
  const picker = host.page.getByRole('dialog');
  for (const tab of await picker.getByRole('tab').all()) {
    await tab.click();
    if (await picker.getByText('Dice Grid', { exact: true }).isVisible()) break;
  }
  await picker.getByText('Dice Grid', { exact: true }).click();
  await check('game: both open Dice Grid', async () =>
    devices.every((d) => path_(d) === '/games/knister'),
  );

  const cell = (dev) => dev.page.locator('[data-room-target="knister.cell.0.0"]');
  const sum = async (dev) => /Write the (\d+) on your sheet/.exec(await text(dev))?.[1];
  const pending = (dev, name) =>
    dev.page.locator('.MuiChip-colorWarning', { hasText: `${name} · ` }).count();

  await guest.page.locator('[data-room-target="knister.roll"]').click();
  let rolled;
  await check('game: the roll of the guest reaches both', async () => {
    const [a, b] = await Promise.all(devices.map(sum));
    rolled = a;
    return a && a === b;
  });
  await cell(guest).click();
  // The label is the cell's coordinates, then `: <n>` once filled; only the number matters here.
  const holds = (dev) => async () =>
    (await cell(dev).getAttribute('aria-label')).endsWith(`: ${rolled}`);
  await check('game: the guest placed the sum on their sheet', holds(guest));
  await check('game: the host sees that the guest has placed', async () => {
    return (await pending(host, guest.name)) === 0 && (await pending(host, host.name)) === 1;
  });
  await check(
    'game: the guest sees who is still missing',
    shows(guest, new RegExp(`Waiting for: ${host.name}`)),
  );

  await guest.page.reload();
  await check('game reload: the guest gets the sheet back', holds(guest), RECONNECT);
  await check('game reload: the guest still waits for the host', async () =>
    shows(guest, new RegExp(`Waiting for: ${host.name}`))(),
  );

  await cell(host).click();
  await check(
    'game reload: the next move of the host reaches the reloaded guest',
    all(
      shows(host, /Everyone has placed it/),
      shows(guest, /Everyone has placed it/),
      shows(guest, /Round: 1\/25/),
    ),
  );
}

/** Device B runs its own server: it joins A's room as a guest and takes the room over. */
async function handoverScenario({ browser, devices }) {
  const host = await device(browser, devices, 'Anna', SERVERS[0]);
  await openRoom(host);
  const invite = await inviteText(host, SERVERS[0].udpPort);
  if (!invite) return record('handover: the host QR code carries wd=', false);
  const standby = await device(browser, devices, 'Ben', SERVERS[1]);
  const third = await device(browser, devices, 'Cleo');
  await standby.page.goto(invite);
  await third.page.goto(invite);
  const names = [host.name, standby.name, third.name];
  await check(
    'handover: device B and the third guest are connected to A',
    all(connectedDirectly(standby), connectedDirectly(third), guestCount(host, 2)),
  );
  for (const d of [host, standby, third]) {
    await check(`handover: ${d.name} lists all three players`, listsPlayers(d, names));
  }

  const handOver = host.page.getByRole('button', { name: `Hand over to ${standby.name}` });
  await check('handover: the host is offered to hand over to device B', () => handOver.isVisible());
  await handOver.click();
  await host.page.getByRole('dialog').getByRole('button', { name: 'Hand over' }).click();

  const port = SERVERS[1].udpPort;
  // The old host's lobby shows no "connected directly" notice (the card decides that when it
  // first appears); B's guest count below proves its connection.
  await check(
    "handover: the old host follows to B's listener",
    async () => (await joinedPort(host)) === port,
    RECONNECT,
  );
  await check(
    "handover: the third guest follows to B's listener",
    all(async () => (await joinedPort(third)) === port, connectedDirectly(third)),
    RECONNECT,
  );
  record(
    "handover: B's QR code carries its own listener",
    Boolean(await inviteText(standby, port)),
  );
  await check('handover: B counts 2 guests connected directly', guestCount(standby, 2), RECONNECT);
  for (const d of [host, standby, third]) {
    await check(`handover: ${d.name} still lists all three players`, listsPlayers(d, names));
  }
}

/** Anna hosts on server A, Ben could host too (server B), Cleo is a guest. `lost`: Ben is the backup. */
async function threeInRoom({ browser, devices, label, lost }) {
  const host = await device(browser, devices, 'Anna', SERVERS[0]);
  await openRoom(host);
  const invite = await inviteText(host, SERVERS[0].udpPort);
  const standby = await device(browser, devices, 'Ben', SERVERS[1]);
  const third = await device(browser, devices, 'Cleo');
  await standby.page.goto(invite);
  await third.page.goto(invite);
  await check(
    `${label}: two guests are connected to A`,
    all(connectedDirectly(standby), connectedDirectly(third), guestCount(host, 2)),
    RECONNECT,
  );
  // The lobby starts a game only with enough players in its list.
  const names = [host.name, standby.name, third.name];
  await check(`${label}: A lists all three players`, listsPlayers(host, names));
  const handOver = host.page.getByRole('button', { name: `Hand over to ${standby.name}` });
  await check(`${label}: B is a standby host`, () => handOver.isVisible());
  // An unplanned change needs the host's choice of a backup device; a handover is one itself.
  if (lost) {
    const backup = host.page.getByRole('switch', {
      name: `${standby.name}'s device is the backup`,
    });
    await backup.click();
    await host.page.getByRole('dialog').getByRole('button', { name: 'Use as backup' }).click();
    await check(`${label}: B is the backup device`, () => backup.isChecked());
    await sleep(BACKUP_READY);
  }
  return { host, standby, third, handOver };
}

/** The whole device is gone: while its listener ran, the guests would stay connected to it. */
async function loseHost(host) {
  await host.context.close();
  servers.get('A').kill();
  servers.delete('A');
}

const hostsRoom = (dev) => () =>
  dev.page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('galaxy_party_state_'));
    const { hostId } = JSON.parse(localStorage.getItem(key));
    return hostId === sessionStorage.getItem('party_my_player_id');
  });

/**
 * Imposter is running (each device holds only its own card) when the host changes: B goes on from
 * the state A mirrored to it. `lost`: A disappears; otherwise A hands the room over.
 */
async function runningGameScenario({ browser, devices, lost }) {
  const label = lost ? 'host lost' : 'handover in a game';
  const room = await threeInRoom({ browser, devices, label, lost });
  const { host, standby, third, handOver } = room;

  await host.page.getByRole('button', { name: 'Choose game & start' }).click();
  await host.page.getByRole('dialog').getByText('Imposter', { exact: true }).click();
  await host.page.getByRole('button', { name: 'Start game' }).click();
  const seen = (dev, n) => shows(dev, new RegExp(`${n} of 3 have read their card`));
  const readCard = async (dev) => {
    await dev.page.getByRole('button', { name: 'Show card' }).click();
    await dev.page.getByRole('button', { name: 'I understood' }).click();
  };
  await check(`${label}: all three got a card`, all(...devices.map((d) => seen(d, 0))));
  await readCard(third);
  await check(`${label}: B sees that Cleo has read the card`, seen(standby, 1));

  if (lost) {
    await loseHost(host);
  } else {
    await host.page.getByRole('button', { name: /back/i }).first().click();
    await handOver.click();
    await host.page.getByRole('dialog').getByRole('button', { name: 'Hand over' }).click();
  }
  const port = SERVERS[1].udpPort;
  await check(
    `${label}: Cleo follows to B's listener`,
    async () => (await joinedPort(third)) === port,
    RECONNECT,
  );
  await check(`${label}: B hosts the room`, hostsRoom(standby), RECONNECT);
  await readCard(standby);
  await check(
    `${label}: the game goes on on B, with the card Cleo read before`,
    all(seen(standby, 2), seen(third, 2)),
    RECONNECT,
  );
  record(
    `${label}: no note that the game is lost`,
    !/could not be saved/.test(await text(standby)),
  );
  if (lost) {
    // Anna is gone for good: B goes on without their card.
    const skip = standby.page.getByRole('button', { name: 'Skip Anna' });
    await check(`${label}: B is offered to skip Anna`, () => skip.isVisible(), RECONNECT);
    await skip.click();
    await standby.page
      .getByRole('dialog')
      .getByRole('button', { name: 'Skip', exact: true })
      .click();
    await check(
      `${label}: the round goes on to the vote without Anna`,
      () => standby.page.getByRole('button', { name: 'Start voting' }).isVisible(),
      RECONNECT,
    );
  }
}

/**
 * Cleo's device loses its key in the middle of Imposter (#1228): it gets no card any more until the
 * host compares the code both devices show and allows it.
 */
async function lostKeyScenario({ browser, devices }) {
  const host = await device(browser, devices, 'Anna', SERVERS[0]);
  await openRoom(host);
  const invite = await inviteText(host, SERVERS[0].udpPort);
  const other = await device(browser, devices, 'Ben');
  const third = await device(browser, devices, 'Cleo');
  await other.page.goto(invite);
  await third.page.goto(invite);
  await check('lost key: two guests are connected', guestCount(host, 2), RECONNECT);
  // The lobby starts a game only with enough players in its list.
  const names = devices.map((d) => d.name);
  await check('lost key: the host lists all three players', listsPlayers(host, names));
  await host.page.getByRole('button', { name: 'Choose game & start' }).click();
  await host.page.getByRole('dialog').getByText('Imposter', { exact: true }).click();
  await host.page.getByRole('button', { name: 'Start game' }).click();
  const card = (dev) => dev.page.getByRole('button', { name: 'Show card' });
  await check(
    'lost key: all three got a card',
    all(...devices.map((d) => () => card(d).isVisible())),
  );

  await third.page.evaluate(async () => {
    const opened = await new Promise((resolve, reject) => {
      const request = indexedDB.open('lgg_device_keys');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const stores = [...opened.objectStoreNames];
    const change = opened.transaction(stores, 'readwrite');
    stores.forEach((name) => change.objectStore(name).clear());
    await new Promise((resolve) => (change.oncomplete = resolve));
    opened.close();
  });
  await third.page.reload();
  const refused = /The host does not recognize this device/;
  const codeIn = async (dev) =>
    /\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(await text(dev))?.[0];
  await check('lost key: Cleo reads why there is no card', shows(third, refused), RECONNECT);
  record('lost key: Cleo has no card', !(await card(third).isVisible()));
  await check('lost key: the host is asked', shows(host, /Unknown device for Cleo/), RECONNECT);
  await check('lost key: both show the same code', async () => {
    const code = await codeIn(host);
    return Boolean(code) && code === (await codeIn(third));
  });
  record('lost key: Ben is not asked', !/Unknown device/.test(await text(other)));

  await host.page.getByRole('button', { name: 'This is Cleo: allow' }).click();
  await check('lost key: Cleo has the card again', () => card(third).isVisible(), RECONNECT);
  record('lost key: the notes are gone', !refused.test(await text(third)));
  await card(third).click();
  await third.page.getByRole('button', { name: 'I understood' }).click();
  await check("lost key: Cleo's moves count again", shows(host, /1 of 3 have read their card/));
}

/** A card game with hidden hands: B goes on from the mirror when device A, the table, is lost. */
async function cardGameScenario({ browser, devices }) {
  const label = 'cards, host lost';
  const { host, standby, third } = await threeInRoom({ browser, devices, label, lost: true });
  await host.page.getByRole('button', { name: 'Choose game & start' }).click();
  const picker = host.page.getByRole('dialog');
  await picker.getByText('Cards & board', { exact: true }).click();
  await picker
    .getByText(/Schwimmen/)
    .first()
    .click();
  await host.page.getByRole('button', { name: 'Deal' }).click();

  const players = [standby, third];
  const button = (dev, name) => dev.page.getByRole('button', { name, exact: true });
  /** The player whose device offers `name` now. */
  const who = async (name) => {
    for (const d of players) if (await button(d, name).isVisible()) return d;
    return null;
  };
  await check(`${label}: a player picks the hand to keep`, () => who('Keep hand'));
  await button(await who('Keep hand'), 'Keep hand').click();
  await check(`${label}: a player can act`, () => who('Pass'));
  // Cleo makes the move that A no longer hears, so it has to reach B later (#2169).
  if ((await who('Pass')) === standby) await button(standby, 'Pass').click();
  await check(`${label}: it is Cleo's turn`, async () => (await who('Pass')) === third);
  /** Own hand and middle, which the player whose turn it is can pick from. */
  const cards = (dev) =>
    dev.page.evaluate(() =>
      [...document.querySelectorAll('[aria-label]')]
        .map((e) => e.getAttribute('aria-label'))
        .filter((name) => /^[♠♥♦♣]/u.test(name))
        .sort()
        .join(' '),
    );
  const before = await cards(third);

  await loseHost(host);
  // The same six cards for Cleo to see, but the turn goes on.
  await button(third, 'Swap all three').click();
  await check(`${label}: B hosts the room`, hostsRoom(standby), RECONNECT);
  await check(
    `${label}: Cleo follows to B's listener`,
    async () => (await joinedPort(third)) === SERVERS[1].udpPort,
    RECONNECT,
  );
  await check(
    `${label}: B runs the game`,
    () => standby.page.getByRole('button', { name: 'Restart game' }).isVisible(),
    RECONNECT,
  );
  await check(
    `${label}: Cleo's move counts on B, whose turn it is now`,
    async () => (await who('Pass')) === standby,
    RECONNECT,
  );
  await button(standby, 'Pass').click();
  await check(`${label}: B's move counts too`, async () => (await who('Pass')) === third);
  await check(
    `${label}: the same cards as before`,
    async () => before.length > 0 && (await cards(third)) === before,
  );
}

/** The free Spieltisch: the hand and the draw pile are the same after the host change. */
async function tabletopScenario({ browser, devices, lost }) {
  const label = lost ? 'tabletop, host lost' : 'tabletop, handover';
  const room = await threeInRoom({ browser, devices, label, lost });
  const { host, standby, third, handOver } = room;
  await host.page.getByRole('button', { name: 'Choose game & start' }).click();
  const picker = host.page.getByRole('dialog');
  await picker.getByRole('tab', { name: 'Cards & board' }).click();
  await picker
    .getByText(/standard/i)
    .first()
    .click();
  const start = host.page.getByRole('button', { name: 'Start game' });
  if (await start.isVisible()) await start.click();
  const hand = (n) => shows(third, new RegExp(`My hand \\(${n}\\)`));
  const pile = (dev, n) => shows(dev, new RegExp(`Draw pile \\(${n}\\)`));
  const draw = () => third.page.getByRole('button', { name: /Draw pile/ }).click();
  await check(`${label}: Cleo sees the full draw pile`, pile(third, 52));
  await draw();
  await check(`${label}: Cleo has one card`, all(hand(1), pile(third, 51)));
  await draw();
  await check(`${label}: Cleo has two cards`, all(hand(2), pile(third, 50)));

  // The header arrow of the table ends the game, so the lobby is opened in the same tab.
  if (!lost) {
    await host.page.evaluate(() => {
      const room = new URLSearchParams(location.search).get('room');
      history.pushState({}, '', `/party?room=${room}`);
      dispatchEvent(new PopStateEvent('popstate'));
    });
  }
  if (lost) {
    await loseHost(host);
  } else {
    await handOver.click();
    await host.page.getByRole('dialog').getByRole('button', { name: 'Hand over' }).click();
  }
  await check(
    `${label}: Cleo follows to B's listener`,
    async () => (await joinedPort(third)) === SERVERS[1].udpPort,
    RECONNECT,
  );
  await check(
    `${label}: B runs the table with the deck after Cleo's two cards`,
    async () => standby.page.url().includes('role=tv') && (await pile(standby, 50)()),
    RECONNECT,
  );
  await check(`${label}: Cleo still holds both cards`, hand(2), RECONNECT);
  await draw();
  await check(`${label}: Cleo draws a third card from B`, all(hand(3), pile(third, 49)), RECONNECT);
}

/** Starts server A again if a scenario lost it. */
async function bringBackA(binary) {
  if (servers.has('A')) return;
  await until(async () => !(await answers(`http://localhost:${SERVERS[0].port}`)));
  await startServer(SERVERS[0], binary);
}

async function run(browser, label, scenario) {
  const devices = [];
  try {
    await scenario(devices);
  } catch (error) {
    if (!(error instanceof CheckFailed)) record(label, false, error.message.split('\n')[0]);
    for (const d of devices) {
      const file = path.join(workDir, `${label}-${d.name}.png`);
      await d.page.screenshot({ path: file, fullPage: true }).catch(() => {});
      const state = await d.page
        .evaluate(() => `${location.href} ${JSON.stringify({ ...sessionStorage })}`)
        .catch(() => '');
      consoleLines.push(`[${d.name}] at the failure: ${state}`);
    }
    process.exitCode = 1;
  } finally {
    await Promise.all(devices.map((d) => d.context.close().catch(() => {})));
  }
}

async function main() {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    throw new Error('playwright not found: npm i --no-save playwright (or set NODE_PATH)');
  }
  if (!existsSync(path.join(ROOT, 'server/dist/index.js'))) {
    throw new Error('server is not built: cd server && npm ci && npm run build');
  }
  workDir = mkdtempSync(path.join(tmpdir(), 'room-listener-e2e-'));
  const binary = buildListener();
  const count = SCENARIOS.some((s) => ['3', '4', '5', '6', '7', '8', '9'].includes(s)) ? 2 : 1;
  for (const server of SERVERS.slice(0, count)) await startServer(server, binary);
  await ensureDevServer();
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    // No host name outside this machine resolves, so no broker and no relay can carry the
    // room: what arrives, arrived over the listener.
    // Without a proxy too: a proxy would resolve the broker names itself.
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * 0.0.0.0, EXCLUDE localhost'],
    env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !/_proxy$/i.test(k))),
  });
  try {
    // Scenario 2 plays in the room of scenario 1.
    if (SCENARIOS.includes('1') || SCENARIOS.includes('2')) {
      await run(browser, 'lobby-and-game', async (devices) => {
        const room = await newRoom(browser, devices, 'Hosty', 'Guesty');
        if (SCENARIOS.includes('1')) await lobbyScenario(room);
        if (SCENARIOS.includes('2')) await gameScenario(room);
      });
    }
    if (SCENARIOS.includes('3')) {
      await run(browser, 'handover', (devices) => handoverScenario({ browser, devices }));
    }
    for (const [id, lost] of [
      ['4', false],
      ['5', true],
    ]) {
      if (!SCENARIOS.includes(id)) continue;
      await run(browser, `running-game-${id}`, (devices) =>
        runningGameScenario({ browser, devices, lost }),
      );
    }
    if (SCENARIOS.includes('6')) {
      await bringBackA(binary);
      await run(browser, 'card-game', (devices) => cardGameScenario({ browser, devices }));
    }
    if (SCENARIOS.includes('7')) {
      await bringBackA(binary);
      await run(browser, 'lost-key', (devices) => lostKeyScenario({ browser, devices }));
    }
    for (const [id, lost] of [
      ['8', false],
      ['9', true],
    ]) {
      if (!SCENARIOS.includes(id)) continue;
      await bringBackA(binary);
      await run(browser, `tabletop-${id}`, (devices) =>
        tabletopScenario({ browser, devices, lost }),
      );
    }
  } finally {
    await browser.close();
  }
}

main()
  .catch((error) => record('harness', false, error.message))
  .finally(() => {
    children.forEach((c) => c.kill());
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length} check(s), ${failed} failed`);
    if (failed && workDir) {
      writeFileSync(path.join(workDir, 'log.txt'), consoleLines.join('\n'));
      console.log(`screenshots and logs: ${workDir}`);
    } else if (workDir) {
      rmSync(workDir, { recursive: true, force: true });
    }
    process.exit(failed ? 1 : 0);
  });
