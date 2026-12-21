// End-to-end check of a running listener with headless Chromium.
//   node test/run.mjs [label] [--http 47801] [--query lite] [--arg --some-chromium-switch]
// Start a listener first (node/listener.mjs or go/listener).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const label = process.argv[2] ?? 'listener';
const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const base = `http://localhost:${opt('http', 47801)}`;
const extra = opt('query', '');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const joined = (page, timeout = 10000) =>
  page
    .waitForFunction(() => window.spike.status === 'joined', null, { timeout })
    .then(
      () => true,
      () => false,
    );
const status = (page) => page.evaluate(() => window.spike.status);

const { fragment, key } = await (await fetch(`${base}/join.json`)).json();
const guestUrl = (k = key) => `${base}/guest.html?key=${k}${extra ? `&${extra}` : ''}#${fragment}`;
// --arg passes one extra Chromium switch (used for the Local Network Access probe).
const browser = await chromium.launch({ args: opt('arg', '') ? [opt('arg', '')] : [] });
console.log(
  `${label}: Chromium ${browser.version()}, join data "${fragment}" (${fragment.length} characters)`,
);

// Separate contexts: separate storage and ICE credentials, like separate phones.
const host = await (await browser.newContext()).newPage();
await host.goto(`${base}/host.html`);
await host.waitForFunction(() => window.spike.open);

const guestA = await (await browser.newContext()).newPage();
await guestA.goto(guestUrl());
check(
  'guest A joins from link data only',
  await joined(guestA),
  `${await guestA.evaluate(() => window.spike.connectMs)} ms to open channel`,
);

await host.evaluate(() => window.publish({ kind: 'state', round: 1 }, { state: true }));
await guestA
  .waitForFunction(() => window.spike.received.length === 1, null, { timeout: 5000 })
  .catch(() => {});
check(
  'host page -> guest message',
  (await guestA.evaluate(() => window.spike.received[0]?.round)) === 1,
);

await guestA.evaluate(() => window.send({ kind: 'move', n: 7 }));
await host
  .waitForFunction(() => window.spike.received.length === 1, null, { timeout: 5000 })
  .catch(() => {});
check(
  'guest -> host page message',
  (await host.evaluate(() => window.spike.received[0]?.data?.n)) === 7,
);

const guestB = await (await browser.newContext()).newPage();
await guestB.goto(guestUrl());
const bJoined = await joined(guestB);
check(
  'late joiner B on the same port, gets cached state',
  bJoined && (await guestB.evaluate(() => window.spike.welcome.state?.round)) === 1,
);
check('host roster has two guests', (await host.evaluate(() => window.spike.roster.length)) === 2);

// Guest reload: the link fragment is gone, join data comes from sessionStorage.
const idBefore = await guestA.evaluate(() => sessionStorage.getItem('spike.id'));
await guestA.goto(`${base}/guest.html`);
const reJoined = await joined(guestA);
check(
  'guest A reconnects silently after reload (no link data)',
  reJoined && (await guestA.evaluate(() => sessionStorage.getItem('spike.id'))) === idBefore,
  `${await guestA.evaluate(() => window.spike.connectMs)} ms`,
);
await host
  .waitForFunction(() => window.spike.roster.length === 2, null, { timeout: 15000 })
  .catch(() => {});
check(
  'roster is back to two after the old connection is dropped',
  (await host.evaluate(() => window.spike.roster.length)) === 2,
);

// Host page reload: guests must not notice.
await host.reload();
await host.waitForFunction(() => window.spike.open);
check(
  'guests still connected after host page reload',
  (await status(guestA)) === 'joined' &&
    (await status(guestB)) === 'joined' &&
    (await host.evaluate(() => window.spike.roster.length)) === 2,
);
await host.evaluate(() => window.publish({ kind: 'state', round: 2 }, { state: true }));
await guestB
  .waitForFunction(() => window.spike.received.some((m) => m.round === 2), null, { timeout: 5000 })
  .catch(() => {});
check(
  'message from reloaded host page reaches guest B',
  await guestB.evaluate(() => window.spike.received.some((m) => m.round === 2)),
);

// A peer with the right address and certificate hash but the wrong room key.
const stranger = await (await browser.newContext()).newPage();
await stranger.goto(guestUrl('wrong-key'));
await stranger
  .waitForFunction(() => ['closed', 'failed'].includes(window.spike.status), null, {
    timeout: 20000,
  })
  .catch(() => {});
check(
  'wrong room key is dropped',
  ['closed', 'failed'].includes(await status(stranger)),
  await status(stranger),
);

// A wrong certificate hash must fail on the guest (host authentication).
const bad = await (await browser.newContext()).newPage();
await bad.goto(guestUrl().replace(/:[\w-]{43}$/, `:${'A'.repeat(43)}`));
check('wrong certificate hash does not connect', !(await joined(bad, 6000)), await status(bad));

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`${label}: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
