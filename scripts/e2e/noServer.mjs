/**
 * Smoke step: without a companion server no page asks the default address `localhost:3000`, and
 * Melodiq shows an empty library instead of a failed connection; with a server set up there, each
 * page asks it (#2598). Runs in a browser because only it sees the requests of a whole page.
 */
const SERVER = 'http://localhost:3000';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
/** Longer than the 2 s between two looks at Melodiq's downloads. */
const WATCH_MS = 3000;
const PAGES = [
  { name: 'Melodiq', path: '/games/melodiq', asks: '/api/songs' },
  { name: 'Game Table', path: '/games/tabletop', asks: '/api/tabletop/games' },
  { name: 'Party', path: '/party', asks: '/api/room-listener' },
];

const shows = (locator) =>
  locator.waitFor({ timeout: 15_000 }).then(
    () => true,
    () => false,
  );

/** Opens `url` on a new device: the open page, and the paths it asks the server for. */
const visit = async (browser, url, stored) => {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 360, height: 720 },
  });
  await context.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, stored);
  const asked = [];
  await context.route(`${SERVER}/**`, (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 404, json: {}, headers: CORS });
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.getByRole('banner').first().waitFor({ timeout: 15_000 });
  return { context, page, asked };
};

export async function checkNoServer(browser, urlBase, record) {
  const check = async ({ name, path, asks }) => {
    const fresh = await visit(browser, urlBase + path, {});
    await fresh.page.waitForTimeout(WATCH_MS);
    record(
      `no server: ${name} asks nothing of ${SERVER}`,
      fresh.asked.length === 0,
      [...new Set(fresh.asked)].join(', '),
    );
    if (name === 'Melodiq') {
      const empty = fresh.page.getByRole('heading', { name: 'Your library is empty' });
      record('no server: Melodiq shows an empty library', await shows(empty));
      if (process.env.SHOTS) {
        await fresh.page.screenshot({ path: `${process.env.SHOTS}/no-server-melodiq.png` });
      }
    }
    await fresh.context.close();

    const paired = await visit(browser, urlBase + path, {
      melodiq_helper_url: SERVER,
      melodiq_helper_token: 'key',
    });
    for (let wait = 0; wait < 15_000 && !paired.asked.includes(asks); wait += 200) {
      await paired.page.waitForTimeout(200);
    }
    record(
      `a server set up: ${name} asks it for ${asks}`,
      paired.asked.includes(asks),
      [...new Set(paired.asked)].join(', '),
    );
    await paired.context.close();
  };
  await Promise.all(PAGES.map(check));
}
