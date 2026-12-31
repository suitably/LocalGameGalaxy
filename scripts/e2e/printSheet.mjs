/**
 * Smoke step: the score sheet of Five Dice is complete on paper (#2280). Paper is narrower than the
 * window, and a layout that changes while the browser prints loses its end: the pages are counted.
 * Many players need the whole width of the paper, and a low window scrolls the sheet in a box.
 * Runs in a browser because only it breaks a page into sheets.
 */
const TIMEOUT = 15_000;
const PRINTS = [
  { width: 1200, height: 800, format: 'A4' },
  { width: 1000, height: 800, format: 'A4' },
  { width: 850, height: 800, format: 'A4' },
  { width: 1200, height: 800, format: 'Letter' },
  { width: 1200, height: 800, format: 'A4', players: 8 },
  { width: 844, height: 390, format: 'A4' },
];
const GAME_KEY = 'kniffel_current_game';
const FIRST = 'Ones';
const LAST = 'Lower total';
const MARK = 'https://row.invalid/';

/** A new game with this many players; the page keeps the game in the storage. */
const setPlayers = (page, count) =>
  page.evaluate(
    ([key, n]) => {
      const game = JSON.parse(localStorage.getItem(key));
      const players = Array.from({ length: n }, (_, i) => ({
        ...game.players[0],
        id: `p${i}`,
        name: `P${i + 1}`,
      }));
      localStorage.setItem(key, JSON.stringify({ ...game, players }));
    },
    [GAME_KEY, count],
  );

/**
 * Puts a tiny link on the name and on the last player's cell of every row and returns what the links
 * stand on. The PDF lists the address of a link in plain text, but only when the link is on one of
 * its sheets, so no PDF reader is needed. The links do not change the layout.
 */
const markRows = (page) =>
  page.evaluate(
    ([mark, last]) => {
      const all = [...document.querySelectorAll('#main-content *')];
      const names = all.filter(
        (el) => el.matches('[title] p') || (!el.childElementCount && el.textContent === last),
      );
      const spots = names.flatMap((name) => {
        const text = name.textContent;
        const row = (name.closest('[title]') ?? name.parentElement).parentElement;
        return [
          [name, text],
          [row.lastElementChild, `${text} (last player)`],
        ];
      });
      return spots.map(([spot, text], i) => {
        const link = document.createElement('a');
        link.href = `${mark}${i}/`;
        link.style.cssText = 'position:absolute;width:4px;height:4px';
        spot.append(link);
        return text;
      });
    },
    [MARK, LAST],
  );

/**
 * What a box with hidden overflow cuts off on paper: the PDF lists those links all the same. Lays the
 * page out as for a print, as wide as A4 between the usual margins of 1 cm.
 */
async function cutOff(page) {
  const fire = (type) => page.evaluate((name) => window.dispatchEvent(new Event(name)), type);
  await fire('beforeprint');
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 718, height: 1047 });
  const cut = await page.evaluate((mark) => {
    const links = [...document.querySelectorAll(`a[href^="${mark}"]`)];
    return links.flatMap(({ href, parentElement: spot }) => {
      const { right, bottom } = spot.getBoundingClientRect();
      for (let box = spot.parentElement; box !== document.body; box = box.parentElement) {
        if (getComputedStyle(box).overflow === 'visible') continue;
        const edge = box.getBoundingClientRect();
        if (right > edge.right + 1 || bottom > edge.bottom + 1) return [href];
      }
      return [];
    });
  }, MARK);
  await page.emulateMedia({ media: null });
  await fire('afterprint');
  return cut;
}

export async function checkPrintSheet(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  for (const { width, height, format, players = 2 } of PRINTS) {
    await page.setViewportSize({ width, height });
    await page.goto(`${urlBase}/games/kniffel`);
    await page.getByText(LAST, { exact: true }).waitFor();
    await setPlayers(page, players);
    await page.reload();
    await page.getByText(`P${players}`, { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const rows = await markRows(page);
    const path =
      process.env.SHOTS && `${process.env.SHOTS}/five-dice-${width}-${format}-${players}.pdf`;
    const pdf = (await page.pdf({ format, path: path || undefined })).toString('latin1');
    const cut = await cutOff(page);
    const onPaper = (address) => pdf.includes(address) && !cut.includes(address);
    const lost = rows.filter((_, i) => !onPaper(`${MARK}${i}/`));
    const found = rows.includes(FIRST) && rows.includes(LAST);
    record(
      `print: the whole score sheet of Five Dice, window ${width} x ${height}, ${format}, ${players} players`,
      found && !lost.length,
      found ? lost.join(', ') : `rows seen: ${rows.join(', ')}`,
    );
  }
  await context.close();
}
