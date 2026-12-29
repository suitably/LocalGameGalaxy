/**
 * Smoke step: in the Game Table settings the button that adds a folder holds its text, and on a
 * phone the path next to it stays readable (#2310). Runs in a browser because only it lays out text.
 */
const SERVER = 'http://localhost:3000';
/** What the companion server answers; every other request gets 404. */
const ANSWERS = {
  '/api/status': { count: 1 },
  '/api/tabletop/status': { gameCount: 12, scanning: false },
  '/api/tabletop/config': { directories: ['/home/party/tabletop/games'] },
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const LANGUAGES = [
  { locale: 'en-US', tab: 'Tabletop games', field: 'Game directories', add: 'Add directory' },
  {
    locale: 'de-DE',
    tab: 'Tabletop-Spiele',
    field: 'Spieleverzeichnisse',
    add: 'Verzeichnis hinzufügen',
  },
];
const SIZES = [
  { width: 360, height: 720 },
  { width: 600, height: 720 },
  { width: 1280, height: 800 },
];
/** Enough for a path like `/home/party/tabletop/games`. */
const MIN_FIELD = 200;

const answer = (route) => {
  const { pathname } = new URL(route.request().url());
  const json = ANSWERS[pathname];
  return route.fulfill({ status: json ? 200 : 404, json: json ?? {}, headers: CORS });
};

export async function checkGameFolders(browser, urlBase, record) {
  const wrong = [];
  for (const { locale, tab, field, add } of LANGUAGES) {
    // A service worker would fetch past `route`.
    const context = await browser.newContext({ locale, serviceWorkers: 'block' });
    await context.addInitScript(
      (url) => localStorage.setItem('melodiq_helper_url', `${url}/`),
      SERVER,
    );
    await context.route(`${SERVER}/**`, answer);
    const page = await context.newPage();
    await page.goto(`${urlBase}/settings/connectivity`);
    await page.getByRole('tab', { name: tab }).click();
    const button = page.getByRole('button', { name: add });
    const path = page.getByRole('textbox', { name: field });
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await button.waitFor();
      const over = await button.evaluate((el) => el.scrollWidth - el.clientWidth);
      const { width } = await path.boundingBox();
      if (over > 0 || width < MIN_FIELD) {
        wrong.push(`${locale} ${size.width}: text ${over} px over, field ${Math.round(width)} px`);
      }
    }
    await context.close();
  }
  record(
    'game folders: the button holds its text next to a readable path',
    !wrong.length,
    wrong.join('; '),
  );
}
