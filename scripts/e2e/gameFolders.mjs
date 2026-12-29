/**
 * Smoke step: in the Game Table settings the button that adds a folder holds its text, and on a
 * phone the path next to it stays readable (#2310); the chip that says whether there is a tunnel
 * stays inside its card and shows its whole text, also with larger text (#2315). Runs in a browser
 * because only it lays out text.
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
  {
    locale: 'en-US',
    tab: 'Tabletop games',
    field: 'Game directories',
    add: 'Add directory',
    tunnel: 'No tunnel',
  },
  {
    locale: 'de-DE',
    tab: 'Tabletop-Spiele',
    field: 'Spieleverzeichnisse',
    add: 'Verzeichnis hinzufügen',
    tunnel: 'Kein Tunnel',
  },
];
const SIZES = [
  { width: 360, height: 720 },
  { width: 600, height: 720 },
  { width: 1280, height: 800 },
];
/** Enough for a path like `/home/party/tabletop/games`. */
const MIN_FIELD = 200;
/** Root font sizes in percent: the default and a larger text size. */
const TEXT_SIZES = [100, 150];

const answer = (route) => {
  const { pathname } = new URL(route.request().url());
  const json = ANSWERS[pathname];
  return route.fulfill({ status: json ? 200 : 404, json: json ?? {}, headers: CORS });
};

/** How far the chip sticks out of its card's content, and how much of its text is cut off, in px. */
const measureChip = (label) => {
  const card = label.closest('.MuiPaper-root');
  const chip = label.closest('.MuiChip-root').getBoundingClientRect();
  const inner =
    card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
  return {
    out: Math.ceil(chip.right - inner),
    cut: Math.max(label.scrollWidth - label.clientWidth, label.scrollHeight - label.clientHeight),
  };
};

export async function checkGameFolders(browser, urlBase, record) {
  const wrong = [];
  const wrongChip = [];
  for (const { locale, tab, field, add, tunnel } of LANGUAGES) {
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
    const chip = page.locator('.MuiChip-label', { hasText: tunnel });
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await button.waitFor();
      const over = await button.evaluate((el) => el.scrollWidth - el.clientWidth);
      const { width } = await path.boundingBox();
      if (over > 0 || width < MIN_FIELD) {
        wrong.push(`${locale} ${size.width}: text ${over} px over, field ${Math.round(width)} px`);
      }
      for (const percent of TEXT_SIZES) {
        await page.evaluate((p) => (document.documentElement.style.fontSize = `${p}%`), percent);
        const { out, cut } = await chip.evaluate(measureChip);
        if (out > 0 || cut > 0) {
          wrongChip.push(`${locale} ${size.width} at ${percent} %: ${out} px out, ${cut} px cut`);
        }
      }
      await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    }
    await context.close();
  }
  record(
    'game folders: the button holds its text next to a readable path',
    !wrong.length,
    wrong.join('; '),
  );
  record(
    'game folders: the tunnel chip stays inside its card with its whole text',
    !wrongChip.length,
    wrongChip.join('; '),
  );
}
