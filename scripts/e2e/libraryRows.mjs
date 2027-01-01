/**
 * Smoke step: in Melodiq's library of 3,000 songs the tab Artists draws only about a screenful of
 * its 1,200 rows, and a tapped row stays where it was when an open artist above it closes (#2595).
 * Runs in a browser because only it lays out and scrolls.
 */
const SERVER = 'http://localhost:3000';
const ARTISTS = 1200;
const SONGS = Array.from({ length: 3000 }, (_, i) => ({
  id: `s${i}`,
  title: `Song ${i}`,
  artist: `Artist ${String(i % ARTISTS).padStart(4, '0')}`,
  album: `Album ${i % ARTISTS}`,
  hasTxt: true,
}));
/** What the companion server answers; every other request gets 404. */
const ANSWERS = {
  '/api/status': { count: SONGS.length },
  '/api/songs': SONGS,
  '/api/melodiq/library/favorites': { songIds: [] },
  '/api/melodiq/library/playlists': [],
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
/** About three screens of rows. */
const MAX_ROWS = 40;
/** How far the open artist is scrolled up: still on the screen, just above it, far above it. */
const DISTANCES = [30, 300, 700, 1500];
/** Row heights are fractions of a pixel, the list counts in whole ones. */
const MAX_MOVE = 4;

const answer = (route) => {
  const json = ANSWERS[new URL(route.request().url()).pathname];
  return route.fulfill({ status: json ? 200 : 404, json: json ?? {}, headers: CORS });
};

/** Opens an artist, scrolls by `distance`, opens the last one in view: px that row then moves. */
const openTwo = async (distance) => {
  const painted = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  const settled = () => new Promise((done) => setTimeout(done, 200));
  const rows = () =>
    [...document.querySelectorAll('[aria-expanded]')].filter((r) => /^Artist/.test(r.textContent));
  let list = rows()[0];
  while (!/auto|scroll/.test(getComputedStyle(list).overflowY)) list = list.parentElement;
  const { top, bottom } = list.getBoundingClientRect();
  const closed = () =>
    rows().filter((row) => {
      const box = row.getBoundingClientRect();
      return row.ariaExpanded === 'false' && box.top >= top && box.bottom <= bottom;
    });
  list.scrollTop = 30_000;
  await settled();
  closed()[0].click();
  await settled();
  list.scrollTop += distance;
  await settled();
  const name = closed().at(-1).textContent;
  const place = () =>
    rows()
      .find((row) => row.textContent === name)
      ?.getBoundingClientRect().top ?? Infinity;
  const before = place();
  closed().at(-1).click();
  let moved = 0;
  for (let frame = 0; frame < 20; frame++) {
    await painted();
    moved = Math.max(moved, Math.abs(place() - before));
  }
  return moved;
};

export async function checkLibraryRows(browser, urlBase, record) {
  // A service worker would fetch past `route`.
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  await context.addInitScript(
    (url) => localStorage.setItem('melodiq_helper_url', `${url}/`),
    SERVER,
  );
  await context.route(`${SERVER}/**`, answer);
  const page = await context.newPage();
  await page.goto(`${urlBase}/games/melodiq`);
  await page.getByRole('tab', { name: 'Artists' }).click();
  const rows = page.getByRole('button', { name: /^Artist \d/ });
  await rows.first().waitFor();
  const drawn = await rows.count();
  record(
    'song library: Artists draws a screenful of its rows',
    drawn < MAX_ROWS,
    `${drawn} of ${ARTISTS} rows`,
  );
  const wrong = [];
  for (const distance of DISTANCES) {
    const moved = await page.evaluate(openTwo, distance);
    if (moved > MAX_MOVE) wrong.push(`${distance} px below the open one: moved ${moved} px`);
  }
  record('song library: a tapped artist stays in place', !wrong.length, wrong.join('; '));
  await context.close();
}
