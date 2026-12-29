/**
 * Smoke step: a first visit on a bad connection never shows raw text keys (#2206).
 * The service worker is blocked, so every page load asks the network for the texts.
 */
const KEY = /\b(app|common|games|hub|party)\.[a-z_]+/;
const DELAY = 1500;
const LOCALES = '**/locales/**';

const open = async (browser) => {
  const context = await browser.newContext({
    locale: 'en-US',
    serviceWorkers: 'block',
    viewport: { width: 360, height: 720 },
  });
  // Kept from the first paint on: a key that is on the page only for a moment counts too.
  await context.addInitScript((source) => {
    const key = new RegExp(source);
    window.seenKeys = new Set();
    new MutationObserver(() => {
      const found = key.exec(document.body?.textContent ?? '');
      if (found) window.seenKeys.add(found[0]);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, KEY.source);
  return { context, page: await context.newPage() };
};
const seenKeys = (page) => page.evaluate(() => [...window.seenKeys].join(' '));
const shows = (locator) =>
  locator.waitFor({ timeout: 15_000 }).then(
    () => true,
    () => false,
  );
const shot = (page, name) =>
  process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/first-visit-${name}.png` });

export async function checkFirstVisit(browser, urlBase, record) {
  const hub = (page) => page.getByRole('heading', { name: 'Sudoku', exact: true }).first();

  const slow = await open(browser);
  const asked = [];
  await slow.context.route(LOCALES, async (route) => {
    const file = new URL(route.request().url()).pathname;
    asked.push(`ask ${file}`);
    await new Promise((resolve) => setTimeout(resolve, DELAY));
    asked.push(`got ${file}`);
    await route.continue().catch(() => {}); // the page may be closed by then
  });
  await slow.page.goto(urlBase);
  await shows(slow.page.getByRole('img', { name: 'Nexumia' }));
  await slow.page.waitForTimeout(700); // the mark fades in late
  await shot(slow.page, 'loading');
  record('first visit, slow texts: the hub appears', await shows(hub(slow.page)));
  const slowKeys = await seenKeys(slow.page);
  record('first visit, slow texts: no raw key', !slowKeys, slowKeys);
  record(
    'first visit, slow texts: the other language comes after the current one',
    asked.slice(0, 2).join() ===
      'ask /locales/en/translation.json,got /locales/en/translation.json',
    asked.join(', '),
  );
  await slow.context.close();

  const broken = await open(browser);
  await broken.context.route(LOCALES, (route) => route.abort());
  await broken.page.goto(urlBase);
  const again = broken.page.getByRole('button', { name: /Try again/ });
  record('first visit, no texts: a "Try again" button', await shows(again));
  const { above, below } = await broken.page
    .getByRole('img', { name: 'Nexumia' })
    .evaluate((image) => ({
      above: image.getBoundingClientRect().top,
      below: window.innerHeight - document.querySelector('button').getBoundingClientRect().bottom,
    }));
  record(
    'first visit, no texts: mark, message and button are in the middle',
    Math.abs(above - below) <= 2,
    `${above} px above, ${below} px below`,
  );
  const brokenKeys = await seenKeys(broken.page);
  record('first visit, no texts: no raw key', !brokenKeys, brokenKeys);
  await shot(broken.page, 'failed');
  await broken.context.unroute(LOCALES);
  await again.click({ timeout: 1000 }).catch(() => {});
  record('first visit, no texts: trying again opens the hub', await shows(hub(broken.page)));
  await broken.context.close();
}
