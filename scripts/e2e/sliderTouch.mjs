/**
 * Smoke step: a finger that scrolls a settings page past a slider leaves the setting alone (#2207).
 * Runs in a browser because only it decides between scrolling and dragging.
 */
const SWIPE = 200;
const STEP = 20;
const FRAME_MS = 16;

/** One finger from `from` by `dx`/`dy`, as the touch screen reports it. */
async function swipe(cdp, page, from, dx, dy) {
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) / STEP;
  await send('touchStart', [from]);
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(FRAME_MS);
    await send('touchMove', [{ x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps }]);
  }
  await send('touchEnd', []);
}

/** The slider's value and range, how far the page has scrolled, and the slider's box. */
const read = (input) =>
  input.evaluate((el) => {
    let top = scrollY;
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (p !== document.scrollingElement) top += p.scrollTop;
    }
    const { x, y, width, height } = el.closest('.MuiSlider-root').getBoundingClientRect();
    const [value, min, max] = [el.value, el.min, el.max].map(Number);
    return { value, min, max, top, x, y: y + height / 2, width };
  });

/** `read` once the page glides no more: the next touch would only stop it and be no tap. */
async function readAtRest(page, input) {
  let last = await read(input);
  for (let still = 0; still < 4;) {
    await page.waitForTimeout(80);
    const now = await read(input);
    still = now.top === last.top ? still + 1 : 0;
    last = now;
  }
  return last;
}

export async function checkSliderTouch(browser, urlBase, record) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 360, height: 720 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(`${urlBase}/settings/games/melodiq`);
  const sliders = page.locator('.MuiSlider-root:not(.Mui-disabled) input[type=range]');
  await sliders.first().waitFor();

  const wrong = { swipe: [], tap: [], drag: [] };
  const count = await sliders.count();
  for (let i = 0; i < count; i++) {
    const input = sliders.nth(i);
    /** Moves a finger that lands far from the thumb, where a jump of the value shows. */
    const touch = async (kind, inward, dy, isRight) => {
      await input.evaluate((el) =>
        el.closest('.MuiSlider-root').scrollIntoView({ block: 'center' }),
      );
      const before = await read(input);
      const right = before.value <= (before.min + before.max) / 2;
      const from = { x: before.x + before.width * (right ? 0.8 : 0.2), y: before.y };
      await swipe(cdp, page, from, right ? -inward : inward, dy);
      const after = await readAtRest(page, input);
      const scrolled = Math.round(after.top - before.top);
      if (!isRight(after.value !== before.value, scrolled)) {
        wrong[kind].push(`slider ${i + 1}: ${before.value} -> ${after.value}, ${scrolled} px`);
      }
    };
    await touch('swipe', 0, -SWIPE, (changed, scrolled) => !changed && scrolled > SWIPE / 4);
    await touch('tap', 0, 0, (changed, scrolled) => changed && !scrolled);
    await touch('drag', 60, 0, (changed, scrolled) => changed && !scrolled);
  }
  record('settings sliders: found', count >= 5, `${count}`);
  record(
    'settings sliders: a swipe scrolls, no value changes',
    !wrong.swipe.length,
    wrong.swipe.join('; '),
  );
  record('settings sliders: a tap sets the value', !wrong.tap.length, wrong.tap.join('; '));
  record(
    'settings sliders: a sideways drag sets the value',
    !wrong.drag.length,
    wrong.drag.join('; '),
  );
  await context.close();
}
