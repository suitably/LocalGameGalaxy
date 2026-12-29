/**
 * Smoke step: the score sheet of Five Dice is complete on paper (#2280). Paper is narrower than the
 * window, and a layout that changes while the browser prints loses its end: the pages are counted.
 * Runs in a browser because only it breaks a page into sheets.
 */
const TIMEOUT = 15_000;
const PRINTS = [
  { width: 1200, height: 800, format: 'A4' },
  { width: 1000, height: 800, format: 'A4' },
  { width: 850, height: 800, format: 'A4' },
  { width: 1200, height: 800, format: 'Letter' },
];
const FIRST = 'Ones';
const LAST = 'Lower total';
const MARK = 'https://row.invalid/';

/**
 * Puts a tiny link on every row of the sheet and returns the names of the rows. The PDF lists the
 * address of a link in plain text, but only when the link is on one of its sheets, so no PDF reader
 * is needed. The links lie on top of the rows and do not change the layout.
 */
const markRows = (page) =>
  page.evaluate(
    ([mark, last]) => {
      const all = [...document.querySelectorAll('#main-content *')];
      const names = all.filter(
        (el) => el.matches('[title] p') || (!el.childElementCount && el.textContent === last),
      );
      return names.map((name, i) => {
        const text = name.textContent;
        const link = document.createElement('a');
        link.href = `${mark}${i}/`;
        link.style.cssText = 'position:absolute;width:4px;height:4px';
        name.append(link);
        return text;
      });
    },
    [MARK, LAST],
  );

export async function checkPrintSheet(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  for (const { width, height, format } of PRINTS) {
    await page.setViewportSize({ width, height });
    await page.goto(`${urlBase}/games/kniffel`);
    await page.getByText(LAST, { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const rows = await markRows(page);
    const path = process.env.SHOTS && `${process.env.SHOTS}/five-dice-${width}-${format}.pdf`;
    const pdf = (await page.pdf({ format, path: path || undefined })).toString('latin1');
    const lost = rows.filter((_, i) => !pdf.includes(`${MARK}${i}/`));
    const found = rows.includes(FIRST) && rows.includes(LAST);
    record(
      `print: the whole score sheet of Five Dice, window ${width}, ${format}`,
      found && !lost.length,
      found ? lost.join(', ') : `rows seen: ${rows.join(', ')}`,
    );
  }
  await context.close();
}
