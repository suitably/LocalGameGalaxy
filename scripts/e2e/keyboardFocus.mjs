/**
 * Smoke step: a keyboard player keeps the focus and sees it (#2212).
 * Runs in a browser because only it takes the focus from disabled and removed buttons and scrolls
 * a focused control into view.
 */
const PHONE = { width: 360, height: 720 };
const TIMEOUT = 15_000;
const MAX_STOPS = 80;
const START = '[data-testid="start-game-bar"] button';

const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (el === document.body) return 'BODY';
    return `${el.tagName} ${(el.ariaLabel || el.textContent).trim().slice(0, 40)}`;
  });

async function open(context, urlBase, game, ready) {
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  await page.goto(`${urlBase}/games/${game}`);
  await page.locator(ready).waitFor();
  return page;
}

/** Presses Enter on `button` and waits for what it opens. */
async function enter(page, button, opens) {
  await button.focus();
  await page.keyboard.press('Enter');
  await opens.waitFor();
}

async function checkRolls(context, urlBase, record) {
  const page = await open(context, urlBase, 'kniffel', '[data-room-target="kniffel.roll"]');
  await page.locator('[data-room-target="kniffel.roll"]').focus();
  for (let roll = 1; roll <= 3; roll++) {
    await page.keyboard.press('Enter');
    await page
      .getByRole('button', { name: `(${roll}/3)` })
      .waitFor({ timeout: 3000 })
      .catch(() => {});
  }
  const now = await focused(page);
  record('keyboard: Enter rolls three times in a row', now.includes('(3/3)'), now);
}

/** Tabs from the top of the setup to the Start button; the controls whose centre the bar covers. */
async function checkBar(context, urlBase, record) {
  const page = await open(context, urlBase, 'whisperword', START);
  await page.evaluate(() => document.getElementById('main-content').focus());
  const covered = [];
  let stops = 0;
  for (; stops < MAX_STOPS; stops++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate((start) => {
      const el = document.activeElement;
      if (el.matches(start)) return null;
      const { top, bottom } = el.getBoundingClientRect();
      const bar = document.querySelector(start).parentElement.getBoundingClientRect();
      return { name: el.ariaLabel || el.textContent, hidden: (top + bottom) / 2 > bar.top };
    }, START);
    if (!stop) break;
    if (stop.hidden) covered.push(stop.name);
  }
  record(
    'keyboard: the Start bar covers no focused control',
    stops > 0 && stops < MAX_STOPS && covered.length === 0,
    covered.join(', '),
  );

  const heading = page.getByRole('heading', { name: /^Pass the phone to/ });
  await enter(page, page.locator(START), heading);
  const now = await focused(page);
  record('keyboard: the first screen of a game has the focus', now.startsWith('H'), now);
}

/** The bar is always in view, so the focus on its button must not scroll the page. */
async function checkNoJump(context, urlBase, record) {
  const page = await open(context, urlBase, 'imposter', START);
  const moved = await page.locator(START).evaluate((button) => {
    let box = button.parentElement;
    while (!/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    if (box.scrollHeight <= box.clientHeight) return 'nothing to scroll';
    const before = box.scrollTop;
    button.focus();
    return box.scrollTop - before;
  });
  record('keyboard: the focus on Start does not scroll the page', moved === 0, String(moved));
}

export async function checkKeyboardFocus(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US', viewport: PHONE });
  // The rules of Imposter open by themselves on a first visit and would hold the focus.
  await context.addInitScript(() => localStorage.setItem('imposter-has-seen-info', 'true'));
  await checkRolls(context, urlBase, record);
  await checkBar(context, urlBase, record);
  await checkNoJump(context, urlBase, record);
  await context.close();
}
