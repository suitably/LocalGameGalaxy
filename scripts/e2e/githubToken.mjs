/**
 * Smoke step: the first press on "Test & save" tests a token that was just typed (#2493). Leaving
 * the field stores the token, and nothing may move the button between press and release. Runs in a
 * browser because only it decides by the position whether a press is a click.
 */
const SIZES = [
  { width: 360, height: 720 },
  { width: 1000, height: 700 },
];
/** About how long a finger or a mouse button stays down. */
const PRESS_MS = 100;
const ANSWER_MS = 5_000;

/** Answers for GitHub, so that no token and no request leaves the machine. */
const answerAsGitHub = (route) =>
  route.fulfill({
    status: 200,
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
    json: { full_name: 'suitably/LocalGameGalaxy' },
  });

export async function checkGitHubToken(browser, urlBase, record) {
  for (const viewport of SIZES) {
    // The service worker would send the request past the route.
    const context = await browser.newContext({
      locale: 'en-US',
      viewport,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    await context.route('https://api.github.com/**', answerAsGitHub);
    const page = await context.newPage();
    await page.goto(`${urlBase}/settings/integrations?highlight=pat`);
    const missing = page.getByText('GitHub key missing');
    await missing.waitFor();
    // The page scrolls to the card shortly after opening and then focuses it; late fonts move it too.
    await page.locator('#settings-section-pat:focus').waitFor();
    await page.evaluate(() => document.fonts.ready);
    // Scroll anchoring hides the move at some scroll positions, and not every browser has it.
    await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });
    await page.locator('#github-pat-input').fill('ghp_typed');

    const button = page.getByRole('button', { name: 'Test & save' });
    // Not to the middle: at the end of the page the button stays where it is when the page shrinks.
    await button.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(PRESS_MS);
    const pressed = await button.boundingBox();
    await page.mouse.up();

    const tested = await page
      .getByText('suitably/LocalGameGalaxy')
      .waitFor({ timeout: ANSWER_MS })
      .then(
        () => true,
        () => false,
      );
    const size = `${viewport.width} x ${viewport.height}`;
    const moved = Math.round(pressed.y - before.y);
    record(`GitHub settings, ${size}: the first press tests a new token`, tested, `${moved} px`);
    record(
      `GitHub settings, ${size}: the warning goes once the test succeeded`,
      tested && (await missing.count()) === 0,
    );
    await context.close();
  }
}
