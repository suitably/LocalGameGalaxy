/**
 * Smoke step: the Start bar of a setup screen has its shadow while content is behind it, and only
 * then (#2382). Runs in a browser because only it lays the page out and scrolls it.
 */
const GAMES = ['guessart', 'storyteller', 'cards', 'werewolf', 'imposter', 'whisperword'];
/** The last one is high enough for every setup screen. */
const WINDOWS = [
  { width: 360, height: 720 },
  { width: 1280, height: 800 },
  { width: 1280, height: 2400 },
];
const BAR = '[data-testid="start-game-bar"]';
const TIMEOUT = 15_000;
const SETTLE = 2_000;

/** Scrolls to a part of the way (0 to 1) and says whether there was anything to scroll. */
const scrollTo = (page, part) =>
  page.locator(BAR).evaluate((bar, share) => {
    let box = bar.parentElement;
    while (!/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const room = box.scrollHeight - box.clientHeight;
    box.scrollTop = room * share;
    return room > 0;
  }, part);

/** Is content behind the bar, and has the bar a shadow? The marker of the bar has no height. */
const look = (page) =>
  page.locator(BAR).evaluate((bar) => {
    let last = bar.previousElementSibling;
    while (last && !last.offsetHeight) last = last.previousElementSibling;
    const hidden = last.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1;
    const { boxShadow } = getComputedStyle(bar);
    const shadow = boxShadow !== 'none' && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(boxShadow);
    return { hidden, shadow };
  });

/** The shadow fades, so a wrong one gets some time to become right. */
async function settled(page) {
  const end = Date.now() + SETTLE;
  // A right answer has to hold: the fade in starts a frame or two after the scroll.
  for (let right = 0; ;) {
    const now = await look(page);
    right = now.hidden === now.shadow ? right + 1 : 0;
    if (right === 3 || Date.now() > end) return now;
    await page.waitForTimeout(60);
  }
}

export async function checkStartBarShadow(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US' });
  // The rules of Imposter open by themselves on a first visit.
  await context.addInitScript(() => localStorage.setItem('imposter-has-seen-info', 'true'));
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  const wrong = [];
  const seen = { hidden: 0, free: 0 };
  for (const game of GAMES) {
    await page.setViewportSize(WINDOWS[0]);
    await page.goto(`${urlBase}/games/${game}`);
    await page.locator(BAR).waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const viewport of WINDOWS) {
      await page.setViewportSize(viewport);
      for (const part of [0, 1]) {
        const scrolls = await scrollTo(page, part);
        const { hidden, shadow } = await settled(page);
        seen[hidden ? 'hidden' : 'free']++;
        if (process.env.SHOTS) {
          const file = `start-bar-${game}-${viewport.width}x${viewport.height}-${part}.png`;
          await page.screenshot({ path: `${process.env.SHOTS}/${file}` });
        }
        if (hidden !== shadow) {
          const where = `${viewport.width}x${viewport.height}${part ? ' at the end' : ''}`;
          wrong.push(`${game} ${where}: ${shadow ? 'shadow over nothing' : 'no shadow'}`);
        }
        if (!scrolls) break;
      }
    }
  }
  record(
    'start bar: a shadow only while content is behind it',
    !wrong.length && seen.hidden > 0 && seen.free > 0,
    `${seen.hidden} with content behind, ${seen.free} without${wrong.length ? `; ${wrong.join('; ')}` : ''}`,
  );
  await context.close();
}
