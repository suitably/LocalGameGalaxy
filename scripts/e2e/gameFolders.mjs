/**
 * Smoke step: in the Game Table settings the button that adds a folder holds its text, and on a
 * phone the path next to it stays readable (#2310); the chip that says whether there is a tunnel
 * stays inside its card and shows its whole text, also with larger text (#2315). In the lists of
 * game folders and of song folders every path is readable to its end, beside its delete button, and
 * so it is in the question before removing one (#2318). Runs in a browser because only it lays out
 * text.
 */
const SERVER = 'http://localhost:3000';
const GAME_FOLDERS = [
  '/home/party/tabletop/games',
  '/home/party/tabletop/kampagnen_und_erweiterungen/eigene',
];
const SONG_FOLDERS = [
  '/home/party/music/karaoke',
  '/home/party/music/karaoke_sammlung_der_familie/eigene',
];
/** What the companion server answers; every other request gets 404. */
const ANSWERS = {
  '/api/status': { count: 1 },
  '/api/tabletop/status': { gameCount: 12, scanning: false },
  '/api/tabletop/config': { directories: GAME_FOLDERS },
  '/api/config/directories': SONG_FOLDERS,
  '/api/config/download-dir': { downloadDir: SONG_FOLDERS[1] },
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const LANGUAGES = [
  {
    locale: 'en-US',
    songs: 'Songs (Melodiq)',
    tab: 'Tabletop games',
    field: 'Game directories',
    add: 'Add directory',
    cancel: 'Cancel',
    tunnel: 'No tunnel',
  },
  {
    locale: 'de-DE',
    songs: 'Songs (Melodiq)',
    tab: 'Tabletop-Spiele',
    field: 'Spieleverzeichnisse',
    add: 'Verzeichnis hinzufügen',
    tunnel: 'Kein Tunnel',
    cancel: 'Abbrechen',
  },
];
const SIZES = [
  { width: 360, height: 720 },
  { width: 600, height: 720 },
  { width: 1280, height: 800 },
];
/** Enough for a path like `/home/party/tabletop/games`. */
const MIN_FIELD = 200;
/** Root font sizes in percent: the default and a larger text size. */
const TEXT_SIZES = [100, 150];
/** The page takes on a new window size a moment after the window; ms until it counts as final. */
const SETTLE = 1000;

const answer = (route) => {
  const { pathname } = new URL(route.request().url());
  const json = ANSWERS[pathname];
  return route.fulfill({ status: json ? 200 : 404, json: json ?? {}, headers: CORS });
};

/** How far the chip sticks out of its card's content, and how much of its text is cut off, in px. */
const measureChip = (label) => {
  const card = label.closest('.MuiPaper-root');
  const chip = label.closest('.MuiChip-root').getBoundingClientRect();
  const inner =
    card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
  return {
    out: Math.ceil(chip.right - inner),
    cut: Math.max(label.scrollWidth - label.clientWidth, label.scrollHeight - label.clientHeight),
  };
};

/** How many texts show one of `paths`, and those that leave their box or run under a button. */
const readPaths = (page, paths) =>
  page.evaluate((wanted) => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const over = [];
    let shown = 0;
    while (texts.nextNode()) {
      const { data, parentElement: box } = texts.currentNode;
      if (!wanted.some((path) => data.includes(path))) continue;
      shown++;
      const range = document.createRange();
      range.selectNodeContents(texts.currentNode);
      const { right } = range.getBoundingClientRect();
      const button = box.closest('li')?.querySelector('button');
      const end = Math.min(
        box.getBoundingClientRect().right,
        button?.getBoundingClientRect().left ?? Infinity,
      );
      if (right > end + 1) over.push(`${data} ${Math.round(right - end)} px over`);
    }
    return { shown, over };
  }, paths);

/** Problems in the list of `paths` at every size, and in the question before removing the last one. */
async function checkList(page, paths, cancel) {
  const wrong = [];
  const last = page.getByRole('listitem').filter({ hasText: paths.at(-1) });
  await last.waitFor();
  const read = async (where, expected) => {
    const end = Date.now() + SETTLE;
    let problems;
    do {
      const { shown, over } = await readPaths(page, paths);
      problems = shown < expected ? [...over, `${shown} of ${expected} paths shown`] : over;
      if (problems.length) await page.waitForTimeout(50);
    } while (problems.length && Date.now() < end);
    wrong.push(...problems.map((problem) => `${where}: ${problem}`));
  };
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await read(`${size.width}`, paths.length);
  }
  await page.setViewportSize(SIZES[0]);
  await last.getByRole('button').click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await read('question', paths.length + 1);
  await dialog.getByRole('button', { name: cancel }).click();
  await dialog.waitFor({ state: 'hidden' });
  return wrong;
}

export async function checkGameFolders(browser, urlBase, record) {
  const wrong = [];
  const wrongChip = [];
  const unreadable = [];
  for (const { locale, songs, tab, field, add, cancel, tunnel } of LANGUAGES) {
    // A service worker would fetch past `route`.
    const context = await browser.newContext({ locale, serviceWorkers: 'block' });
    await context.addInitScript(
      (url) => localStorage.setItem('melodiq_helper_url', `${url}/`),
      SERVER,
    );
    await context.route(`${SERVER}/**`, answer);
    const page = await context.newPage();
    await page.goto(`${urlBase}/settings/connectivity`);
    await page.getByRole('tab', { name: tab }).click();
    const button = page.getByRole('button', { name: add });
    const path = page.getByRole('textbox', { name: field });
    const chip = page.locator('.MuiChip-label', { hasText: tunnel });
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await button.waitFor();
      const over = await button.evaluate((el) => el.scrollWidth - el.clientWidth);
      const { width } = await path.boundingBox();
      if (over > 0 || width < MIN_FIELD) {
        wrong.push(`${locale} ${size.width}: text ${over} px over, field ${Math.round(width)} px`);
      }
      for (const percent of TEXT_SIZES) {
        await page.evaluate((p) => (document.documentElement.style.fontSize = `${p}%`), percent);
        const { out, cut } = await chip.evaluate(measureChip);
        if (out > 0 || cut > 0) {
          wrongChip.push(`${locale} ${size.width} at ${percent} %: ${out} px out, ${cut} px cut`);
        }
      }
      await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    }
    const games = await checkList(page, GAME_FOLDERS, cancel);
    await page.getByRole('tab', { name: songs }).click();
    const music = await checkList(page, SONG_FOLDERS, cancel);
    unreadable.push(...[...games, ...music].map((problem) => `${locale} ${problem}`));
    await context.close();
  }
  record(
    'game folders: the button holds its text next to a readable path',
    !wrong.length,
    wrong.join('; '),
  );
  record(
    'game folders: the tunnel chip stays inside its card with its whole text',
    !wrongChip.length,
    wrongChip.join('; '),
  );
  record(
    'game and song folders: every path is readable to its end beside its delete button',
    !unreadable.length,
    unreadable.join('; '),
  );
}
