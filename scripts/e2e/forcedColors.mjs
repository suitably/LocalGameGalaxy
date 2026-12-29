/**
 * Smoke step: a contrast theme of the system shows what is chosen (#2279).
 * Runs in a browser because only it replaces the colours of a page (`forced-colors: active`).
 * Emulated in Chromium: the palettes of real Windows contrast themes differ.
 */
const TIMEOUT = 15_000;
/** Contrast a mark needs against what surrounds it (WCAG 1.4.11), and a text (1.4.3). */
const MARK = 3;
const TEXT = 4.5;

/** Reads colours of an element as contrast ratios; runs in the page. */
const contrasts = (el) => {
  const rgb = (colour) => (colour.match(/[\d.]+/g) ?? []).map(Number);
  const luminance = (colour) => {
    const [r, g, b] = rgb(colour).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  const page = getComputedStyle(document.body).backgroundColor;
  const own = getComputedStyle(el);
  const clear = (rgb(own.backgroundColor)[3] ?? 1) === 0;
  const fill = clear ? page : own.backgroundColor;
  const outlined = own.outlineStyle !== 'none' && parseFloat(own.outlineWidth) >= 2;
  return {
    fill: ratio(fill, page),
    text: ratio(own.color, fill),
    ink: ratio(own.color, page),
    outline: outlined ? ratio(own.outlineColor, page) : 1,
  };
};

async function checkScheme(browser, urlBase, record, colorScheme) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 1100, height: 800 },
    forcedColors: 'active',
    colorScheme,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  const report = (name, ok, seen) =>
    record(`contrast theme, ${colorScheme}: ${name}`, ok, JSON.stringify(seen));
  /** The chosen control is filled and its text readable, the other one is not filled. */
  const filled = async (name, chosen, other) => {
    // Colours may still be on their way.
    await page.waitForTimeout(400);
    const on = await chosen.evaluate(contrasts);
    const off = await other.evaluate(contrasts);
    report(name, on.fill >= MARK && on.text >= TEXT && off.fill < MARK, { on, off });
  };

  await page.goto(`${urlBase}/settings/general`);
  const size = (name) => page.getByRole('button', { name, exact: true });
  await size('Extra large').click();
  await filled('the chosen text size', size('Extra large'), size('Large'));
  const entry = (name) => page.getByRole('navigation').getByRole('button', { name, exact: true });
  await filled('the open settings page', entry('General'), entry('Audio'));

  await page.goto(`${urlBase}/`);
  const area = (name) => page.getByRole('button', { name, exact: true });
  await area('Music').click();
  await filled('the chosen area of the hub', area('Music'), area('Card games'));

  await page.goto(`${urlBase}/games/sudoku`);
  await filled('the difficulty of Sudoku', size('Medium'), size('Hard'));
  const cell = page.locator('[data-cell="4-4"]');
  await cell.click();
  const selected = await cell.evaluate(contrasts);
  const next = await page.locator('[data-cell="4-5"]').evaluate(contrasts);
  report(
    'the cell of Sudoku chosen with the mouse',
    selected.outline >= MARK && next.outline < MARK,
    {
      selected,
      next,
    },
  );

  await page.goto(`${urlBase}/games/qwixx`);
  await page.locator('[data-chain-cell], [aria-pressed="false"]').nth(2).click();
  const cross = await page.locator('[aria-pressed="true"] svg').first().evaluate(contrasts);
  report('a crossed number of Color Rows', cross.ink >= MARK, cross);
  await context.close();
}

export async function checkForcedColors(browser, urlBase, record) {
  await Promise.all(
    ['light', 'dark'].map((scheme) => checkScheme(browser, urlBase, record, scheme)),
  );
}
