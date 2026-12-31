/**
 * Smoke step: the rules of an imported game file stay text inside their dialog (#2193).
 * Runs in a browser because DOMPurify does not work in the unit tests' happy-dom.
 */
const FOREIGN = 'https://rules-image.example';
const COVER = `position:fixed;inset:0;z-index:99999;background:url(${FOREIGN}/x.png)`;
const GAME = {
  name: 'Smoke rules',
  ruleText:
    '<h2>Goal</h2><p class="MuiBackdrop-root" style="text-align:center">Win <b>tricks</b>.</p>' +
    `<a href="${FOREIGN}/login" target="_self" class="x" style="${COVER}">Sign in again</a>` +
    '<a href="/settings">Settings link</a><img src="x" onerror="document.title=1">',
  widgets: { a: { id: 'a', type: 'label', x: 10, y: 10, width: 80, height: 30, text: 'A' } },
};

export async function checkImportedRules(browser, urlBase, record) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 360, height: 720 },
  });
  const page = await context.newPage();
  const foreign = [];
  await context.route(`${FOREIGN}/**`, (route) => {
    foreign.push(route.request().url());
    return route.abort();
  });
  const button = (name) => page.getByRole('button', { name, exact: true });

  await page.goto(`${urlBase}/games/tabletop`);
  await button('Manage games').click();
  await button('Import Steam Workshop').click();
  await page.locator('input[type=file][accept*=".vtt"]').setInputFiles({
    name: 'smoke-rules.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(GAME)),
  });
  await button('Play now').click();
  await button('Menu').click();
  await page.getByRole('menuitem', { name: 'How to play', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: 'Game rules' });
  await dialog.getByText('Sign in again').waitFor();
  // Time for the opening animation, and for an image a style would load.
  await page.waitForTimeout(500);
  const seen = await dialog.evaluate((root) => {
    const links = [...root.querySelectorAll('a')];
    const content = links[0].parentElement;
    const { width, height } = links[0].getBoundingClientRect();
    return {
      styled: content.querySelectorAll('[style], [class], img').length,
      html: content.querySelector('p').outerHTML,
      links: links.map((a) => ['href', 'target', 'rel'].map((name) => a.getAttribute(name))),
      covers: width >= innerWidth || height >= innerHeight / 2,
    };
  });
  const [web, inApp] = seen.links;
  record(
    'imported rules: text without styles',
    !seen.styled && seen.html === '<p>Win <b>tricks</b>.</p>',
  );
  record('imported rules: a link does not cover the app', !seen.covers);
  record('imported rules: nothing loaded from another host', !foreign.length, foreign.join(' '));
  record(
    'imported rules: links open in a new tab, none points into the app',
    web.join(' ') === `${FOREIGN}/login _blank noopener noreferrer` && !inApp.some(Boolean),
    JSON.stringify(seen.links),
  );
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/imported-rules.png` });
  await context.close();
}
