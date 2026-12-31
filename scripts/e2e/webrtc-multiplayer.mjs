#!/usr/bin/env node
/**
 * Multi-browser harness for the one-lobby epic (#647); not part of CI.
 *
 *   npm run e2e:multiplayer            # N=3 browsers
 *   N=5 CHROME=/usr/bin/google-chrome npm run e2e:multiplayer
 *
 * Needs `playwright` (resolved with require, so `NODE_PATH=<dir with node_modules>` works too),
 * a Chrome/Chromium (`CHROME` or Playwright's own), and `cd signaling && npm ci` for the tracker.
 * It starts the tracker (`npm run tracker`, port 8000) and the dev server (`npm run dev`, 5173)
 * unless they already answer, then runs:
 *   1. WebRTC (Melodiq): N-1 phones join, ping/pong keeps them, a reload keeps the slot, a
 *      closed phone leaves the host's roster within 16 s, a dropped network reconnects, a phone
 *      notices a closed host at once and finds it again (#1522), a late phone joins.
 *      Then the links of "Connect phones" (`ONLY_PHONE_LINKS=1` runs only these): from the party
 *      room, also in the old form `/#/party?…`, a phone comes to the game, not to the hub; from
 *      the hub, opening the room keeps the phone that is connected; a link with Melodiq's own old
 *      code is forwarded (#1268).
 *   2. Lobby -> game -> lobby for every party game, with N-1 guests following the host.
 *   3. Host takeover: the host leaves, a guest is offered to take over after ~20 s, the old host comes back
 *      and steps down (#467 S2).
 *   4. A guest's network goes silent for 30 s (Wi-Fi to mobile data): it must not take over,
 *      and everyone keeps the host (needs `MQTT_RELAY`, which can cut a browser off).
 *   5. Gartic Phone with a watching host (#657-#659): the host sees the spectator view, a
 *      guest's sent sentence survives the host's and a guest's visit to the lobby.
 * Lobby scenarios need an MQTT broker (`lgg/party`, `lgg/room`): the public ones, or a local
 * MQTT-over-WebSocket broker given as `MQTT_RELAY=ws://localhost:1884` — the harness then
 * routes the app's broker WebSockets there (useful offline or in a sandbox). The result is
 * printed per scenario (PASS / FAIL / SKIP) and the exit code is 1 if anything failed.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const N = Number(process.env.N || 3);
const BASE = process.env.BASE_URL || 'http://localhost:5173';
const TRACKER = process.env.TRACKER_URL || 'ws://localhost:8000';
const MQTT_RELAY = process.env.MQTT_RELAY || '';
const GAMES = process.env.GAMES
  ? process.env.GAMES.split(',').filter(Boolean)
  : [
      'garticphone',
      'guessart',
      'storyteller',
      'knister',
      'kniffel',
      'qwixx',
      'melodiq-notes',
      'melodiq',
    ];
const results = [];
const children = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const record = (name, status, note = '') => {
  results.push({ name, status, note });
  console.log(`${status.padEnd(5)} ${name}${note ? ` - ${note}` : ''}`);
};
const until = async (fn, ms, step = 500) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* retry */
    }
    if (Date.now() > end) return false;
    await sleep(step);
  }
};
const answers = (url) =>
  fetch(url).then(
    () => true,
    () => false,
  );

async function ensure(name, url, cmd, args, cwd) {
  if (await answers(url)) return;
  const child = spawn(cmd, args, { cwd, stdio: 'ignore', detached: false });
  children.push(child);
  if (!(await until(() => answers(url), 40000))) throw new Error(`${name} did not start`);
}

async function main() {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('playwright not found: npm i --no-save playwright (or set NODE_PATH)');
    process.exit(2);
  }
  const httpTracker = TRACKER.replace('ws', 'http');
  let trackerUp = true;
  try {
    await ensure('tracker', httpTracker, 'npm', ['run', 'tracker'], process.cwd());
  } catch (e) {
    trackerUp = false;
    console.warn(
      `tracker: ${e.message} (run "cd signaling && npm ci"); WebRTC scenarios are skipped`,
    );
  }
  await ensure('dev server', BASE, 'npm', ['run', 'dev'], process.cwd());

  const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  });
  const open = async (init) => {
    const ctx = await browser.newContext();
    const net = { cut: false };
    if (MQTT_RELAY) await relayMqtt(ctx, net);
    if (init) await ctx.addInitScript(init);
    return { ctx, net, page: await ctx.newPage() };
  };

  try {
    if (process.env.SKIP_WEBRTC) record('webrtc scenarios', 'SKIP', 'SKIP_WEBRTC set');
    else if (trackerUp) {
      await Promise.all([
        process.env.ONLY_PHONE_LINKS ? null : webrtcScenarios(open),
        partyRoomLinkScenario(open),
        hubConnectScenario(open),
        oldLinkScenario(open),
      ]);
    } else record('webrtc scenarios', 'SKIP', 'no tracker');
    if (process.env.ONLY_PHONE_LINKS) return;
    for (const game of GAMES) await lobbyScenario(open, game);
    await hostTakeoverScenario(open);
    await watchingHostScenario(open);
    if (MQTT_RELAY) await silentGuestScenario(open);
    else record('lobby: a silent guest keeps the host', 'SKIP', 'needs MQTT_RELAY');
  } finally {
    await browser.close();
  }
}

/**
 * Pipes the app's public-broker WebSockets to the local broker in `MQTT_RELAY`. While `net.cut`
 * is set, messages are dropped both ways without closing the socket, like a phone whose Wi-Fi
 * went away: the app only notices through its MQTT keepalive.
 */
async function relayMqtt(ctx, net) {
  await ctx.routeWebSocket(/\/\/broker\.(hivemq\.com|emqx\.io)[:/]/, (route) => {
    const upstream = new WebSocket(MQTT_RELAY, 'mqtt');
    upstream.binaryType = 'arraybuffer';
    const pending = [];
    upstream.onopen = () => pending.splice(0).forEach((m) => upstream.send(m));
    upstream.onmessage = (e) => !net.cut && route.send(Buffer.from(e.data));
    upstream.onclose = () => route.close().catch(() => {});
    route.onMessage((m) => {
      if (net.cut) return;
      if (upstream.readyState === 1) upstream.send(m);
      else pending.push(m);
    });
    route.onClose(() => upstream.close());
  });
}

/**
 * A guest's invite to the host's lobby room: the end-to-end key (session storage of the host,
 * `galaxy_room_key_<room>`) rides in the fragment like in the real invite link (ADR 0009).
 */
const inviteUrl = async (hostPage, room) => {
  const key = await hostPage.evaluate((r) => sessionStorage.getItem(`galaxy_room_key_${r}`), room);
  return `${BASE}/party?room=${room}${key ? `#key=${key}` : ''}`;
};

/** The device's one party code; Melodiq opened from the hub uses it too (#1268). */
const hostPartyId = (page) => page.evaluate(() => localStorage.getItem('galaxy_host_room_code'));

async function webrtcScenarios(open) {
  const trackers = JSON.stringify([TRACKER]);
  const init = `localStorage.setItem('melodiq_tracker_urls', ${JSON.stringify(trackers)});`;
  const host = await open(init);
  await host.page.goto(`${BASE}/games/melodiq`);
  const party = await until(() => hostPartyId(host.page), 15000);
  if (!party) return record('webrtc: host party id', 'FAIL', 'no party id in storage');
  const phoneUrl = `${BASE}/games/melodiq?role=client&party=${party}&tracker=${encodeURIComponent(TRACKER)}`;
  const connected = (p) => p.evaluate(() => window.__melodiq_rtc_connected === true);

  const phones = [];
  for (let i = 1; i < N; i++) {
    const phone = await open();
    await phone.page.goto(phoneUrl);
    phones.push(phone);
  }
  const allUp = await until(
    async () => (await Promise.all(phones.map((p) => connected(p.page)))).every(Boolean),
    60000,
  );
  record(`webrtc: ${N - 1} phones join`, allUp ? 'PASS' : 'FAIL');
  if (!allUp) return;

  await sleep(12000);
  const still = await Promise.all(phones.map((p) => connected(p.page)));
  record(
    'webrtc: ping/pong keeps phones connected for 12 s',
    still.every(Boolean) ? 'PASS' : 'FAIL',
  );

  await phones[0].page.reload();
  record(
    'webrtc: reload reconnects the same phone',
    (await until(() => connected(phones[0].page), 40000)) ? 'PASS' : 'FAIL',
  );

  const gone = phones.pop();
  await gone.page.close();
  record(
    'webrtc: closed phone observed (host keeps others)',
    (await until(
      async () => (await Promise.all(phones.map((p) => connected(p.page)))).every(Boolean),
      20000,
    ))
      ? 'PASS'
      : 'FAIL',
    'host roster removal <= 16 s is covered by heartbeat.test.ts',
  );

  await phones[0].ctx.setOffline(true);
  await sleep(2000);
  await phones[0].ctx.setOffline(false);
  record(
    'webrtc: phone reconnects after offline',
    (await until(() => connected(phones[0].page), 60000)) ? 'PASS' : 'FAIL',
  );

  // The heartbeat would notice after 15 s; the closed channel (`close` of the peer) has to be faster.
  await host.page.goto('about:blank');
  const noticed = await until(async () => !(await connected(phones[0].page)), 8000);
  record('webrtc: phone notices a closed host within 8 s', noticed ? 'PASS' : 'FAIL');
  await host.page.goto(`${BASE}/games/melodiq`);
  record(
    'webrtc: phone finds the host again after it came back',
    noticed && (await until(() => connected(phones[0].page), 60000)) ? 'PASS' : 'FAIL',
  );

  const late = await open();
  await late.page.goto(phoneUrl);
  record(
    'webrtc: late phone joins',
    (await until(() => connected(late.page), 60000)) ? 'PASS' : 'FAIL',
  );
  await Promise.all([host, late, ...phones].map((x) => x.ctx.close()));
}

const TRACKER_INIT = `localStorage.setItem('melodiq_tracker_urls', ${JSON.stringify(JSON.stringify([TRACKER]))});`;
const phoneConnected = (p) => p.evaluate(() => window.__melodiq_rtc_connected === true);
const directUrl = (party) =>
  `${BASE}/games/melodiq?role=client&party=${party}&tracker=${encodeURIComponent(TRACKER)}`;

/** Opens "Connect phones" and returns the link its "Copy link" button copies. */
async function connectPhonesLink(host) {
  await host.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await host.page
    .getByRole('button', { name: /Connect phones|Handys verbinden/i })
    .first()
    .click();
  await host.page
    .getByRole('button', { name: /Copy link|Link kopieren/i })
    .first()
    .click();
  return host.page.evaluate(() => navigator.clipboard.readText());
}

/** "Connect phones" while Melodiq runs in a party room: the link goes through the lobby (#647). */
async function partyRoomLinkScenario(open) {
  const host = await open(TRACKER_INIT);
  await host.page.goto(`${BASE}/party?launch=melodiq`);
  await host.page.getByRole('button', { name: /Jetzt starten|Start now/i }).click();
  const link = await connectPhonesLink(host);
  const { origin, hash } = new URL(link);
  await Promise.all(
    [
      ['as shown', link],
      ['old form /#/party', `${origin}/${hash}`],
    ].map(async ([form, url]) => {
      const phone = await open(TRACKER_INIT);
      await phone.page.goto(url);
      const name = `melodiq in a party room: phone link (${form})`;
      const left = await until(() => new URL(phone.page.url()).pathname !== '/', 10000);
      if (!left) record(name, 'FAIL', 'the phone stays on the hub');
      else {
        const inGame = await until(() => phone.page.url().includes('role=client'), 20000);
        record(name, inGame ? 'PASS' : 'SKIP', inGame ? '' : 'in the lobby (no MQTT broker?)');
      }
      await phone.ctx.close();
    }),
  );
  await host.ctx.close();
}

/** Melodiq from the hub: opening the party room keeps the phone that is connected (#1268). */
async function hubConnectScenario(open) {
  const host = await open(TRACKER_INIT);
  await host.page.goto(`${BASE}/games/melodiq`);
  const party = await until(() => hostPartyId(host.page), 15000);
  const first = await open(TRACKER_INIT);
  await first.page.goto(directUrl(party));
  const name = 'melodiq from the hub: "Connect phones" keeps the connected phone';
  if (!(await until(() => phoneConnected(first.page), 40000))) {
    record(name, 'FAIL', 'the phone never connected');
  } else {
    // Every loss of the connection from here on is counted.
    await first.page.evaluate(() => {
      window.__lost = 0;
      setInterval(() => window.__melodiq_rtc_connected !== true && window.__lost++, 50);
    });
    const link = await connectPhonesLink(host);
    const inRoom = await until(() => host.page.url().includes(`room=${party}`), 5000);
    await sleep(4000);
    const lost = await first.page.evaluate(() => window.__lost);
    record(name, inRoom && lost === 0 ? 'PASS' : 'FAIL', `${host.page.url()}, lost ${lost}`);

    const second = await open(TRACKER_INIT);
    await second.page.goto(link);
    const inGame = await until(() => second.page.url().includes('role=client'), 20000);
    const up = inGame && (await until(() => phoneConnected(second.page), 40000));
    record(
      'melodiq from the hub: a phone joins through the room and connects',
      up ? 'PASS' : inGame ? 'FAIL' : 'SKIP',
      inGame ? '' : 'in the lobby (no MQTT broker?)',
    );
    await second.ctx.close();
  }
  await Promise.all([host, first].map((x) => x.ctx.close()));
}

/** A link with the code Melodiq had for itself until #1268 leads to the room's code. */
async function oldLinkScenario(open) {
  const host = await open(
    `${TRACKER_INIT}localStorage.setItem('melodiq_party_id', 'OLD123');localStorage.setItem('galaxy_host_room_code', 'NEWER1');`,
  );
  await host.page.goto(`${BASE}/games/melodiq`);
  const phone = await open(TRACKER_INIT);
  await phone.page.goto(directUrl('OLD123'));
  const up = await until(
    async () => phone.page.url().includes('party=NEWER1') && (await phoneConnected(phone.page)),
    50000,
  );
  record(
    'melodiq: a link with the old code still connects',
    up ? 'PASS' : 'FAIL',
    phone.page.url(),
  );
  await Promise.all([host, phone].map((x) => x.ctx.close()));
}

async function lobbyScenario(open, game) {
  const name = `lobby -> ${game}`;
  const host = await open();
  await host.page.goto(`${BASE}/party?launch=${game}`);
  const room = await until(
    () => host.page.evaluate(() => localStorage.getItem('galaxy_host_room_code')),
    15000,
  );
  if (!room) return record(name, 'FAIL', 'host has no room code');
  const guests = [];
  for (let i = 1; i < N; i++) {
    const g = await open();
    await g.page.goto(await inviteUrl(host.page, room));
    guests.push(g);
  }
  const joined = await until(async () => {
    const text = await host.page.innerText('body');
    return Number(/(?:Players|Spieler)[^()]*\((\d+)\)/i.exec(text)?.[1] ?? 0) >= N;
  }, 20000);
  if (!joined) {
    await Promise.all([host, ...guests].map((x) => x.ctx.close()));
    return record(name, 'SKIP', `host never saw ${N} players (public MQTT brokers not reachable?)`);
  }
  const start = host.page.getByRole('button', { name: /Jetzt starten|Start now/i });
  if (!(await start.isVisible().catch(() => false))) {
    await Promise.all([host, ...guests].map((x) => x.ctx.close()));
    return record(name, 'SKIP', 'no start button (lobby/MQTT not reachable?)');
  }
  await start.click();
  const everyoneIn = await until(async () => {
    const urls = [host, ...guests].map((x) => x.page.url());
    return urls.every((u) => u.includes('/games/') && (u.includes(room) || u.includes('party=')));
  }, 25000);
  record(`lobby -> ${game}: guests follow the host`, everyoneIn ? 'PASS' : 'FAIL');
  if (everyoneIn) await backToLobby(host, guests, game);
  await Promise.all([host, ...guests].map((x) => x.ctx.close()));
}

/** The host closes its tab: a guest takes over (#467 S2) and can start a game for the rest. */
async function hostTakeoverScenario(open) {
  const name = 'lobby: a guest takes over when the host closes its tab';
  const host = await open();
  await host.page.goto(`${BASE}/party?launch=knister`);
  const room = await until(
    () => host.page.evaluate(() => localStorage.getItem('galaxy_host_room_code')),
    15000,
  );
  const guests = [];
  for (let i = 1; i < Math.max(N, 3); i++) {
    const g = await open();
    await g.page.goto(await inviteUrl(host.page, room));
    guests.push(g);
  }
  const hostOf = (x) =>
    x.page.evaluate((r) => {
      const state = JSON.parse(localStorage.getItem(`galaxy_party_state_${r}`) || '{}');
      return { hostId: state.hostId, me: sessionStorage.getItem('party_my_player_id') };
    }, room);
  await until(async () => (await hostOf(guests[0])).hostId, 15000);
  await sleep(4000); // everyone has pinged at least once
  // Leave the page (like a closed tab) but keep the tab's session, so it can come back.
  await host.page.goto('about:blank');
  const t0 = Date.now();
  // No backup was named: a guest is offered to take over and confirms.
  const takeOver = guests[0].page.getByRole('button', {
    name: /Take over hosting|Leitung übernehmen/i,
  });
  if (
    await until(
      () =>
        takeOver
          .first()
          .isVisible()
          .catch(() => false),
      45000,
    )
  ) {
    await takeOver.first().click();
    await guests[0].page
      .getByRole('dialog')
      .getByRole('button', { name: /Take over hosting|Leitung übernehmen/i })
      .click();
  }
  const taken = await until(async () => {
    const views = await Promise.all(guests.map(hostOf));
    const newHost = views[0].hostId;
    return (
      views.every((v) => v.hostId === newHost) && views.some((v) => v.me === newHost) && newHost
    );
  }, 45000);
  const secs = Math.round((Date.now() - t0) / 1000);
  record(name, taken ? 'PASS' : 'FAIL', taken ? `after ${secs} s` : 'no new host');
  if (taken) {
    // The old host comes back to the room: it must accept the new host, not split the room.
    await host.page.goto(`${BASE}/party?room=${room}`);
    const settled = await until(async () => {
      const views = await Promise.all([host, ...guests].map(hostOf));
      return views.every((v) => v.hostId === taken);
    }, 20000);
    await sleep(8000); // a few more pings: the old host must not take the room back
    const views = await Promise.all([host, ...guests].map(hostOf));
    const stable = settled && views.every((v) => v.hostId === taken);
    record(
      'lobby: the old host comes back and steps down',
      stable ? 'PASS' : 'FAIL',
      stable ? '' : JSON.stringify(views),
    );
  }
  await Promise.all([host, ...guests].map((x) => x.ctx.close().catch(() => {})));
}

const BACK_TO_LOBBY = /^(?!.*(share|teilen)).*(zur party|back to (the )?party|lobby)/i;

/**
 * The game's way back to the lobby: a button that says so, else the header's back arrow. The
 * lobby itself shows "Home" there, so the arrow is only found once the game is on the screen.
 */
async function lobbyControl(page, ms) {
  const named = page.getByRole('button', { name: BACK_TO_LOBBY }).first();
  const arrow = page.getByRole('banner').getByRole('button', { name: /^(Back|Zurück)$/ });
  return until(async () => {
    if (await named.isVisible()) return named;
    return (await arrow.isVisible()) && arrow;
  }, ms);
}

/** The host watches Gartic Phone; the game survives visits to the lobby (#657, #658, #659). */
async function watchingHostScenario(open) {
  const name = 'garticphone: watching host, game goes on during lobby visits';
  const host = await open();
  await host.page.goto(`${BASE}/party?launch=garticphone`);
  const room = await until(
    () => host.page.evaluate(() => localStorage.getItem('galaxy_host_room_code')),
    15000,
  );
  const guests = [];
  for (let i = 0; i < 2; i++) {
    const g = await open();
    await g.page.goto(await inviteUrl(host.page, room));
    guests.push(g);
  }
  const all = [host, ...guests];
  const fail = async (why) => {
    record(name, 'FAIL', why);
    await Promise.all(all.map((x) => x.ctx.close().catch(() => {})));
  };
  // The watch switch is among the folded room options.
  const options = host.page.getByRole('button', { name: /Raum-Optionen|Room options/i });
  if (!(await until(() => options.isVisible().catch(() => false), 15000))) {
    return fail('host has no room options');
  }
  await options.click();
  const watch = host.page.getByLabel(/Zuschauen|Watch/i);
  if (!(await until(() => watch.isVisible().catch(() => false), 15000))) {
    return fail('host has no watch switch');
  }
  await watch.check();
  const start = host.page.getByRole('button', { name: /Jetzt starten|Start now/i });
  if (!(await until(() => start.isVisible().catch(() => false), 20000))) {
    return fail('no start button');
  }
  await sleep(3000);
  await start.click();
  const inGame = await until(
    () => all.every((x) => x.page.url().includes('/games/garticphone')),
    20000,
  );
  if (!inGame) return fail('not everyone opened the game');
  // By its label: the lobby with its name field stays on the screen until the game has loaded,
  // although the address is the game's already (#2176).
  const box = guests[0].page.getByRole('textbox', { name: /Your sentence|Dein Satz/i });
  if (!(await until(() => box.isVisible().catch(() => false), 20000))) {
    return fail('guest sees no prompt field');
  }
  await box.fill('A cat rides a bike');
  await guests[0].page.getByRole('button', { name: /Absenden|Submit/i }).click();
  const spectating = () =>
    host.page
      .getByText('A cat rides a bike')
      .first()
      .isVisible()
      .catch(() => false);
  const watching = await until(async () => {
    const chip = host.page.getByRole('tab', { name: /✓/ });
    if ((await chip.count()) === 0) return false;
    await chip.first().click();
    return spectating();
  }, 20000);
  if (!watching) return fail('host does not see the sent sentence in the spectator view');
  // The host visits the lobby and comes back: the game is not dealt again.
  const hostBack = await lobbyControl(host.page, 10000);
  if (!hostBack) return fail('host has no way back to the lobby');
  await hostBack.click();
  await until(() => new URL(host.page.url()).pathname === '/party', 10000);
  await sleep(3000);
  const guestsStayed = guests.every((g) => g.page.url().includes('/games/garticphone'));
  await host.page
    .getByRole('button', { name: /beitreten|fortsetzen|Join|Resume/i })
    .first()
    .click();
  await until(() => host.page.url().includes('/games/garticphone'), 10000);
  // A guest visits the lobby too, and comes back.
  const g1 = guests[1].page;
  const guestBack = await lobbyControl(g1, 10000);
  if (!guestBack) return fail('guest has no way back to the lobby');
  await guestBack.click();
  await until(() => new URL(g1.url()).pathname === '/party', 10000);
  await sleep(4000);
  const guestStaysInLobby = new URL(g1.url()).pathname === '/party';
  await g1
    .getByRole('button', { name: /beitreten|fortsetzen|Join|Resume/i })
    .first()
    .click();
  await until(() => g1.url().includes('/games/garticphone'), 10000);
  await sleep(3000);
  const kept =
    !(await box.isVisible().catch(() => false)) &&
    (await until(async () => {
      const chip = host.page.getByRole('tab', { name: /✓/ });
      if ((await chip.count()) === 0) return false;
      await chip.first().click();
      return spectating();
    }, 10000));
  const ok = guestsStayed && guestStaysInLobby && kept;
  record(
    name,
    ok ? 'PASS' : 'FAIL',
    ok ? '' : JSON.stringify({ guestsStayed, guestStaysInLobby, kept }),
  );
  await Promise.all(all.map((x) => x.ctx.close().catch(() => {})));
}

/** A guest hears nothing for 30 s and comes back: it must not have made itself host. */
async function silentGuestScenario(open) {
  const name = 'lobby: a silent guest keeps the host';
  const host = await open();
  await host.page.goto(`${BASE}/party?launch=garticphone`);
  const room = await until(
    () => host.page.evaluate(() => localStorage.getItem('galaxy_host_room_code')),
    15000,
  );
  const guests = [];
  for (let i = 1; i < Math.max(N, 3); i++) {
    const g = await open();
    await g.page.goto(await inviteUrl(host.page, room));
    guests.push(g);
  }
  const all = [host, ...guests];
  const view = (x) =>
    x.page.evaluate((r) => {
      const state = JSON.parse(localStorage.getItem(`galaxy_party_state_${r}`) || '{}');
      const me = sessionStorage.getItem('party_my_player_id');
      return {
        hostId: state.hostId,
        me,
        claims: Boolean(sessionStorage.getItem(`party_host_id_${r}`)),
      };
    }, room);
  const hostId = await until(async () => (await view(host)).me, 15000);
  await until(
    async () => (await Promise.all(guests.map(view))).every((v) => v.hostId === hostId),
    15000,
  );
  await sleep(4000);
  const lowest = guests[0]; // the first guest has the lowest seat: it would take over
  lowest.net.cut = true;
  await sleep(30000);
  lowest.net.cut = false;
  await sleep(10000);
  const views = await Promise.all(all.map(view));
  const ok = views.every((v) => v.hostId === hostId) && !views[1].claims && views[0].claims;
  record(name, ok ? 'PASS' : 'FAIL', ok ? '' : JSON.stringify(views));
  await Promise.all(all.map((x) => x.ctx.close().catch(() => {})));
}

/**
 * The host leaves the game for the lobby. Room games keep running (guests stay), and the host
 * ends them with the lobby's "End game"; games that end on leaving take everyone back at once.
 * Either way every guest must end up in the lobby.
 */
async function backToLobby(host, guests, game) {
  const name = `${game} -> lobby: guests follow the host back`;
  if (game === 'melodiq-notes') {
    // Melodiq Notes keeps it in the players panel behind "Invite players".
    const invite = host.page.getByRole('button', { name: /Mitspieler einladen|Invite players/i });
    if (await until(() => invite.first().isVisible(), 13000)) {
      await invite.first().click();
      const named = host.page.getByRole('button', { name: BACK_TO_LOBBY }).first();
      await until(() => named.isVisible(), 5000);
    }
  }
  const back = await lobbyControl(host.page, 13000);
  if (!back) {
    const names = await host.page
      .getByRole('button')
      .evaluateAll((els) =>
        els.map((e) => e.getAttribute('aria-label') || e.textContent).slice(0, 25),
      );
    return record(name, 'SKIP', `no "back to lobby" control for the host (${names.join(' | ')})`);
  }
  const label =
    (await back.textContent().catch(() => '')) || (await back.getAttribute('aria-label'));
  await back.click();
  // Room games go on while the host visits the lobby (#657); the host ends them there.
  await until(() => new URL(host.page.url()).pathname === '/party', 10000);
  await sleep(3000);
  const stayed = guests.every((g) => new URL(g.page.url()).pathname !== '/party');
  if (stayed) {
    record(`${game}: guests stay in the game while the host visits the lobby`, 'PASS');
    const end = host.page.getByRole('button', { name: /Spiel (für alle )?beenden|End game/i });
    if (
      await until(
        () =>
          end
            .first()
            .isVisible()
            .catch(() => false),
        8000,
      )
    ) {
      await end.first().click();
      // The lobby asks first.
      await host.page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Beenden|End game)/i })
        .click({ timeout: 5000 });
    }
  }
  const back2 = await until(
    () => [host, ...guests].every((x) => new URL(x.page.url()).pathname === '/party'),
    20000,
  );
  const status = (x) =>
    x.page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('galaxy_party_state_'))
        .map((k) => {
          const st = JSON.parse(localStorage.getItem(k) || '{}');
          const me = sessionStorage.getItem('party_my_player_id');
          return `${st.status} host=${st.hostId === me ? 'me' : st.hostId} epoch=${st.hostEpoch ?? 0}`;
        })
        .join(','),
    );
  const detail = back2
    ? ''
    : `host ${host.page.url()} [${await status(host)}]; guests ${(
        await Promise.all(guests.map(async (g) => `${g.page.url()} [${await status(g)}]`))
      ).join(' ')}`;
  record(name, back2 ? 'PASS' : 'FAIL', back2 ? '' : `clicked "${label}"; ${detail}`);
}

main()
  .catch((e) => {
    console.error(e);
    results.push({ name: 'harness', status: 'FAIL', note: String(e.message) });
  })
  .finally(() => {
    children.forEach((c) => c.kill());
    const failed = results.filter((r) => r.status === 'FAIL').length;
    console.log(`\n${results.length} scenario(s), ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
