/**
 * Smoke step: the line that says what to do is whole on a 360 x 720 phone in every card game of the
 * game table, also in extra large text (#2530). Runs in a browser because only it lays out the page.
 */
const SCREEN = { width: 360, height: 720 };
const GAMES = [
  'schwimmen',
  'durak',
  'arschloch',
  'skat',
  'maumau',
  'schwarzer-peter',
  'golf',
  'cabo',
];

/** How many pixels of the status line are cut off by the window or by a box that scrolls. */
const hiddenStatus = () => {
  const status = document.querySelector('[data-testid="table-status"]');
  const line = status.getBoundingClientRect();
  let top = Math.max(0, line.top);
  let bottom = Math.min(innerHeight, line.bottom);
  for (let box = status.parentElement; box; box = box.parentElement) {
    if (getComputedStyle(box).overflowY === 'visible') continue;
    const edge = box.getBoundingClientRect();
    top = Math.max(top, edge.top + box.clientTop);
    bottom = Math.min(bottom, edge.top + box.clientTop + box.clientHeight);
  }
  return Math.round(line.height - Math.max(0, bottom - top));
};

/** Deals one game and says how much of the line is cut off; '' when it is whole. */
async function check(browser, urlBase, game, textSize) {
  const context = await browser.newContext({ locale: 'en-US', viewport: SCREEN });
  await context.addInitScript((size) => localStorage.setItem('lgg_text_size', size), textSize);
  const page = await context.newPage();
  await page.goto(`${urlBase}/games/tabletop?local=1&gameId=${game}`);
  await page.getByRole('button', { name: 'Deal', exact: true }).click();
  await page.getByRole('button', { name: /reveal/ }).click();
  await page.getByTestId('table-status').waitFor();
  const hidden = await page.evaluate(hiddenStatus);
  await context.close();
  return hidden > 0 ? `${game}: ${hidden} px cut off` : '';
}

export async function checkCardTable(browser, urlBase, record) {
  for (const textSize of ['standard', 'xlarge']) {
    const found = await Promise.all(GAMES.map((game) => check(browser, urlBase, game, textSize)));
    const wrong = found.filter(Boolean);
    record(
      `card games: a phone shows all of what to do, ${textSize} text`,
      !wrong.length,
      wrong.join('; '),
    );
  }
}
