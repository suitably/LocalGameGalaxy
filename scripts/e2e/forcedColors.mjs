/**
 * Smoke step: a contrast theme of the system shows what is chosen (#2279) and the parts that are
 * drawn with a fill alone: sliders, primary buttons, colours to choose from, pieces (#2328), sheet
 * previews, seats and cards (#2335).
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
  // What lies behind the element.
  let ground = page;
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { backgroundColor } = getComputedStyle(p);
    if ((rgb(backgroundColor)[3] ?? 1) === 0) continue;
    ground = backgroundColor;
    break;
  }
  const outlined = own.outlineStyle !== 'none' && parseFloat(own.outlineWidth) >= 2;
  return {
    fill: ratio(fill, page),
    text: ratio(own.color, fill),
    ink: ratio(own.color, ground),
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

  await page.goto(`${urlBase}/settings/games/melodiq-notes`);
  const slider = page.locator('.MuiSlider-root').first();
  await slider.waitFor();
  const parts = {};
  for (const part of ['rail', 'track', 'thumb']) {
    parts[part] = await slider.locator(`.MuiSlider-${part}`).evaluate(contrasts);
  }
  report(
    'rail, track and thumb of a slider',
    Object.values(parts).every(({ fill }) => fill >= MARK),
    parts,
  );

  await page.goto(`${urlBase}/settings/games/melodiq`);
  /** Different colours that a list of controls is filled with. */
  const fills = (controls) =>
    controls.evaluateAll((all) => [
      ...new Set(all.map((el) => getComputedStyle(el).backgroundColor)),
    ]);
  const profile = page.getByRole('button', { name: /^Change colou?r/ }).first();
  await profile.waitFor();
  const seen = { profile: await fills(profile) };
  await profile.click();
  const choices = page.getByRole('radio');
  await choices.first().waitFor();
  const edge = await page.locator('.MuiPopover-paper').evaluate((el) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(el);
    return { outlineStyle, outlineWidth };
  });
  report('the frame of a popover', edge.outlineStyle === 'solid', edge);
  seen.choices = await fills(choices);
  report(
    'the colours of a profile',
    seen.choices.length === (await choices.count()) && seen.choices.includes(seen.profile[0]),
    seen,
  );

  await page.goto(`${urlBase}/games/kniffel`);
  const roll = page.getByRole('button', { name: /^Roll/ }).first();
  const button = await roll.evaluate(contrasts);
  report('the frame of a primary button', button.outline >= MARK, button);
  await roll.click();
  await page.getByRole('button', { name: /^Die 1:/ }).click();
  const dice = page.getByRole('button', { name: /^Die [12]:/ });
  await page.waitForTimeout(400);
  const held = await fills(dice);
  report('a held die of Five Dice', held.length === 2, held);

  await page.goto(`${urlBase}/`);
  const icon = page.locator('.MuiCardActionArea-root', { hasText: 'Five Dice' }).locator('svg');
  const drawn = await icon.first().evaluate(contrasts);
  report('the icon of a game', drawn.ink >= MARK, drawn);
  /** The wordmark is an image: it has to fit the page, whatever colour mode the app is set to. */
  const wordmark = async (mode) => {
    await page.evaluate((m) => localStorage.setItem('lgg_color_mode', m), mode);
    await page.reload();
    const image = page.getByRole('img', { name: 'Nexumia', exact: true });
    await image.waitFor();
    return image.evaluate((el) => el.decode().then(() => el.currentSrc));
  };
  const own = await wordmark(colorScheme);
  const other = await wordmark(colorScheme === 'dark' ? 'light' : 'dark');
  report('the wordmark in the other colour mode of the app', own !== '' && own === other, {
    same: own === other,
  });
  await wordmark('system');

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
  await page.locator('[data-chain-cell], [aria-pressed="false"]').first().waitFor();
  const rows = await fills(page.getByRole('group', { name: /^(Red|Yellow|Green|Blue)/ }));
  report('the colours of Color Rows', rows.length === 4, rows);
  await page.locator('[data-chain-cell], [aria-pressed="false"]').nth(2).click();
  await page.waitForTimeout(400);
  const cross = await page.locator('[aria-pressed="true"] svg').first().evaluate(contrasts);
  report('a crossed number of Color Rows', cross.ink >= MARK, cross);
  await page.getByRole('button', { name: 'Color Rows Classic', exact: true }).click();
  const preview = page.getByRole('dialog').locator('.MuiCardActionArea-root .MuiPaper-root');
  await preview.first().waitFor();
  const sheet = await fills(preview.first().locator('> *'));
  report('the preview of a sheet of Color Rows', sheet.length === 4, sheet);

  await page.goto(`${urlBase}/games/tabletop?local=1&gameId=skat`);
  await page.getByRole('button', { name: 'Deal', exact: true }).click();
  await page.getByRole('button', { name: /reveal$/ }).click();
  const seats = page.getByTestId('seat-color');
  await seats.first().waitFor();
  const seatColours = await fills(seats);
  report('the colours of the seats of a card game', seatColours.length === 3, seatColours);

  await page.goto(`${urlBase}/games/tabletop?local=1&gameId=standard-cards`);
  await page.getByRole('button', { name: /^Shuffle & deal/ }).click();
  const card = page.getByTestId('hand-fan-card').locator('> *').first();
  await card.waitFor();
  const look = () =>
    card.evaluate((el) => {
      const { backgroundColor, boxShadow } = getComputedStyle(el);
      return { backgroundColor, boxShadow };
    });
  const face = await look();
  report(
    'a card in the hand is white and has an edge',
    face.backgroundColor === 'rgb(255, 255, 255)' && face.boxShadow !== 'none',
    face,
  );
  await card.hover({ position: { x: 8, y: 60 } });
  await page.waitForTimeout(400);
  const hovered = await look();
  report(
    'a card in the hand keeps its edge under the pointer',
    hovered.boxShadow === face.boxShadow,
    hovered,
  );
  await context.close();
}

export async function checkForcedColors(browser, urlBase, record) {
  await Promise.all(
    ['light', 'dark'].map((scheme) => checkScheme(browser, urlBase, record, scheme)),
  );
}
