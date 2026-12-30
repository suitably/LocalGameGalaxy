/**
 * Smoke step: what one taps in a game is written in the fonts of the app (#2367). Browsers do not let
 * a `<button>` inherit the font, so a bare `ButtonBase` shows Arial unless the theme says otherwise.
 * Runs in a browser because only it has a font of its own for buttons.
 */
const TIMEOUT = 15_000;
const TEXT_FONT = 'Figtree Variable';
/** DESIGN.md section 3.1 allows these two. */
const APP_FONTS = [TEXT_FONT, 'Bricolage Grotesque Variable'];

/** Seed of the deal: a random one gives some hand 31 or three aces in 1 of 60 deals, which ends the round. */
const DEAL_SEED = 1;

const SUIT = /^[♠♥♦♣]$/;

/** First font of every element inside the buttons that holds text itself, with that text. */
const fontsOf = (buttons) =>
  buttons.evaluateAll((all) =>
    all
      .flatMap((button) => [button, ...button.querySelectorAll('*')])
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
      .map((el) => ({
        text: el.textContent.trim(),
        font: getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, ''),
      })),
  );

export async function checkGameFonts(browser, urlBase, record) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 360, height: 720 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);

  /** At least `least` texts, all in `fonts`. */
  const check = async (name, buttons, least, fonts = [TEXT_FONT]) => {
    await buttons.first().waitFor();
    const found = (await fontsOf(buttons)).filter(({ text }) => !SUIT.test(text));
    const wrong = found.filter(({ font }) => !fonts.includes(font));
    record(
      `fonts: ${name}`,
      found.length >= least && !wrong.length,
      `${found.length} texts${wrong.length ? `, wrong: ${JSON.stringify(wrong.slice(0, 3))}` : ''}`,
    );
  };
  const allButtons = (name) =>
    check(`every button of ${name}`, page.locator('button'), 1, APP_FONTS);

  await page.goto(`${urlBase}/games/wordle`);
  await check('the keys of Word Guess', page.locator('[data-touch-exempt]'), 26);
  await allButtons('Word Guess');

  await page.goto(`${urlBase}/games/qwixx`);
  const numbers = page.locator('button[aria-pressed]').filter({ hasText: /^\d+$/ });
  await check('the numbers of Color Rows', numbers, 44);
  /** Two digits have to fit the narrow cells of a phone. */
  const cut = await numbers.evaluateAll((all) =>
    all.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent),
  );
  record('fonts: the numbers of Color Rows fit their cells at 360 px', !cut.length, cut.join(' '));
  await allButtons('Color Rows');

  await page.goto(`${urlBase}/games/knister`);
  await check(
    'the number bar of Dice Grid',
    page.locator('button').filter({ hasText: /^\d+$/ }),
    11,
  );
  await allButtons('Dice Grid');
  await page.locator('button[data-room-target^="knister.cell"]').first().click();
  await check('the number picker of Dice Grid', page.getByRole('dialog').locator('button'), 11);

  /** Only `newSeed()` asks for a single 32-bit number. */
  await page.addInitScript((seed) => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (array) =>
      array instanceof Uint32Array && array.length === 1 ? array.fill(seed) : random(array);
  }, DEAL_SEED);
  await page.goto(`${urlBase}/games/tabletop?local=1&gameId=schwimmen`);
  await page.getByRole('button', { name: 'Deal', exact: true }).click();
  await page.getByRole('button', { name: /reveal$/ }).click();
  await page.getByRole('button', { name: 'Keep hand', exact: true }).click();
  await page.getByRole('button', { name: /reveal$/ }).click();
  const cards = page.locator('button[aria-pressed]').filter({ hasText: /[♠♥♦♣]/ });
  await check('the cards one can tap in a card game', cards, 6);
  /** Figtree has no suits, and what a system puts in their place may differ in size (PlayingCard.tsx). */
  const suits = (await fontsOf(cards)).filter(({ text }) => SUIT.test(text));
  record(
    'fonts: the suits of the cards do not depend on the font of the text',
    suits.length >= 12 && suits.every(({ font }) => !APP_FONTS.includes(font)),
    `${suits.length} suits`,
  );
  await allButtons('a card game');

  await context.close();
}
