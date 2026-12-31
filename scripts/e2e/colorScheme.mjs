/**
 * Smoke step: the parts the browser draws itself (scroll bars, the arrows of number fields) follow
 * the colour mode of the app, before it starts, while it runs, on TV views and on paper (#2278).
 * Runs in a browser because only it applies `index.css`, the media queries and the theme together.
 */
const TIMEOUT = 15_000;
const KEY = 'lgg_color_mode';

/** `html` colours the scroll bar of the page, `body` is what every control inherits. */
const schemes = (page) =>
  page.evaluate(() =>
    [document.documentElement, document.body]
      .map((el) => getComputedStyle(el).colorScheme)
      .join('/'),
  );

/** A page of a device whose system is `system` and whose app setting is `stored`. */
async function open(browser, { system, stored }) {
  const context = await browser.newContext({ locale: 'en-US', colorScheme: system });
  if (stored) {
    await context.addInitScript(([key, mode]) => localStorage.setItem(key, mode), [KEY, stored]);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  return page;
}

async function checkBeforeStart(browser, urlBase, record) {
  for (const [system, stored, wanted] of [
    ['dark', null, 'dark'],
    ['light', null, 'light'],
    ['light', 'dark', 'dark'],
    ['dark', 'light', 'light'],
  ]) {
    const page = await open(browser, { system, stored });
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.goto(urlBase);
    const now = await schemes(page);
    record(
      `colour scheme: ${wanted} before the app starts (system ${system}, setting ${stored})`,
      now === `${wanted}/${wanted}`,
      now,
    );
    await page.context().close();
  }
}

async function checkSetting(browser, urlBase, record) {
  const page = await open(browser, { system: 'light' });
  await page.goto(`${urlBase}/settings/general`);
  for (const [name, mode] of [
    ['Dark', 'dark'],
    ['Light', 'light'],
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.locator(`html[data-color-mode="${mode}"]`).waitFor();
    const now = await schemes(page);
    record(`colour scheme: ${mode} once it is chosen`, now === `${mode}/${mode}`, now);
    if (mode === 'light') continue;
    await page.emulateMedia({ media: 'print' });
    const paper = await schemes(page);
    record('colour scheme: light on paper', paper === 'light/light', paper);
    await page.emulateMedia({ media: null });
  }
  await page.context().close();
}

async function checkTv(browser, urlBase, record) {
  const page = await open(browser, { system: 'light', stored: 'light' });
  await page.goto(`${urlBase}/tv`);
  await page.locator('h1, h2, h3').first().waitFor();
  const now = await schemes(page);
  record('colour scheme: a TV view stays dark in the light mode', now === 'dark/dark', now);
  await page.context().close();
}

export async function checkColorScheme(browser, urlBase, record) {
  await checkBeforeStart(browser, urlBase, record);
  await checkSetting(browser, urlBase, record);
  await checkTv(browser, urlBase, record);
}
