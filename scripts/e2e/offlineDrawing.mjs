/**
 * Drawing without the web host, in the app's two languages (#2597): part of `offline-host.mjs`.
 *
 * The service worker does not precache all of Excalidraw (`ON_DEMAND_MODULE` in `vite.config.ts`), so a
 * canvas that was never opened before must still open, take a line and speak the app's language. Mermaid is
 * not in the build: such text stays text when pasted, and no menu offers it.
 */
const TIMEOUT = 10_000;
/** What to tap to reach the canvas of GuessArt, and a text of Excalidraw itself in that language. */
const LANGUAGES = {
  de: { taps: ['Spiel starten', 'Tiere', 'Hund'], library: 'Bibliothek' },
  en: { taps: ['Start game', 'Animals', 'Dog'], library: 'Library' },
};
const MERMAID = 'flowchart TD\n A[Dog] --> B[Cat]';

const picture = (page) => page.locator('canvas.static').evaluate((canvas) => canvas.toDataURL());

async function drawLine(page, { x, y, width, height }) {
  const empty = await picture(page);
  await page.keyboard.press('p');
  await page.mouse.move(x + width * 0.4, y + height * 0.4);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.6, y + height * 0.6, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  return (await picture(page)) !== empty;
}

/** Pastes Mermaid text on an empty canvas and returns the types of the elements it became. */
async function pasteMermaid(page, { x, y, width, height }) {
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.evaluate((text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  }, MERMAID);
  await page.waitForTimeout(2_000);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(500);
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  return copied.elements.map(({ type }) => type);
}

/** The entries of the menu with further tools that a player sees. */
async function furtherTools(page) {
  await page.locator('.App-toolbar__extra-tools-trigger').click();
  const entries = page.locator('.App-toolbar__extra-tools-dropdown .dropdown-menu-item');
  await entries.first().waitFor({ timeout: TIMEOUT });
  return entries.filter({ visible: true }).allInnerTexts();
}

/** `context` has the app in its service worker; the web host at `web` is gone. */
export async function checkOfflineDrawing(context, web, record) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: web });
  for (const [language, { taps, library }] of Object.entries(LANGUAGES)) {
    const page = await context.newPage();
    page.setDefaultTimeout(TIMEOUT);
    const name = `web host gone: drawing in "${language}"`;
    try {
      await page.addInitScript((code) => localStorage.setItem('lgg_language', code), language);
      await page.goto(`${web}/games/guessart`);
      for (const tap of taps) await page.getByRole('button', { name: tap }).first().click();
      const canvas = page.locator('canvas.interactive');
      await canvas.waitFor({ timeout: TIMEOUT });
      // Hidden beside its icon in a narrower window
      const text = page.getByText(library, { exact: true });
      await text.waitFor({ state: 'attached', timeout: TIMEOUT });
      await page.waitForTimeout(1_000);
      const box = await canvas.boundingBox();
      record(`${name}: the canvas speaks it and takes a line`, await drawLine(page, box));
      const types = await pasteMermaid(page, box);
      const onlyText = types.length > 0 && types.every((type) => type === 'text');
      record(`${name}: pasted Mermaid text stays text`, onlyText, types.join());
      const tools = await furtherTools(page);
      record(
        `${name}: no menu offers Mermaid`,
        tools.length > 0 && !tools.some((tool) => /mermaid/i.test(tool)),
        tools.join(', ').replaceAll('\n', ' '),
      );
    } catch (error) {
      record(name, false, error.message);
    }
    await page.close();
  }
}
