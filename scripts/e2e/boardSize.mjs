/**
 * Smoke step: Sudoku and Word Guess use the room of the window (#2276). In a low, wide window board
 * and controls stand side by side and fit without scrolling, on a big screen the Sudoku board grows,
 * and on phones both keep their size. Runs in a browser because only it lays out the page.
 */
const LOW_WINDOWS = [
  [1366, 768],
  [1280, 720],
  [1366, 650],
  [1024, 600],
  [1280, 580],
  [960, 540],
  [720, 700],
];
/** Sudoku windows that keep the stacked layout: [width, height, least board, largest board]. */
const STACKED = [
  [360, 720, 328, 328],
  [700, 600, 320, 320],
  [2560, 1300, 720, 720],
];
/** Phones held sideways and a window as low: [width, height, Sudoku board, Word Guess tile]. */
const SIDEWAYS = [
  [900, 450, 354, 57],
  [844, 390, 294, 47],
  [667, 375, 279, 44.5],
];
const MIN_BOARD = 320;
/** Width a digit needs to be hit (DESIGN.md section 4). */
const MIN_KEY = 48;
const MIN_TILE = 60;
/** Equal readings in a row, 50 ms apart, that count as final; and the longest wait for them in ms. */
const STEADY = 6;
const SETTLE = 3000;

/** Box of the board and of everything one plays with, and whether board and controls overlap. */
const measure = ([boardSelector, keySelector]) => {
  const box = (el) => el.getBoundingClientRect();
  const board = box(document.querySelector(boardSelector));
  const keys = [...document.querySelectorAll(keySelector)].map(box);
  const all = [board, ...keys];
  return {
    board: board.width,
    key: Math.min(...keys.map((key) => key.width)),
    keys: keys.length,
    fits: all.every((b) => b.top >= 0 && b.bottom <= innerHeight && b.right <= innerWidth),
    apart: keys.every(
      (key) => key.left >= board.right || key.top >= board.bottom || key.bottom <= board.top,
    ),
  };
};
const SUDOKU = ['[role="grid"]', '[data-digit]'];
const WORD_GUESS = ['[role="group"][aria-label] > [role="img"]', '[data-touch-exempt]'];

/**
 * Resizes the window, waits until the page stops changing and says what is wrong then. A size read
 * at once may still belong to the layout of the window before.
 */
async function check(page, [width, height], selectors, problem) {
  await page.setViewportSize({ width, height });
  const end = Date.now() + SETTLE;
  let size = await page.evaluate(measure, selectors);
  for (let same = 0; same < STEADY && Date.now() < end;) {
    await page.waitForTimeout(50);
    const next = await page.evaluate(measure, selectors);
    same = JSON.stringify(next) === JSON.stringify(size) ? same + 1 : 0;
    size = next;
  }
  const found = problem(size);
  return found ? [`${width}x${height}: ${found} ${JSON.stringify(size)}`] : [];
}

const near = (value, wanted) => Math.abs(value - wanted) <= 1;

export async function checkBoardSize(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  const report = (name, wrong) => record(name, !wrong.length, wrong.join('; '));

  await page.goto(`${urlBase}/games/sudoku`);
  await page.locator(SUDOKU[1]).first().waitFor();
  const low = [];
  for (const size of LOW_WINDOWS) {
    low.push(
      ...(await check(page, size, SUDOKU, (m) => {
        if (m.board < MIN_BOARD) return 'small board';
        if (!m.fits || !m.apart) return 'does not fit';
        return m.key < MIN_KEY ? 'narrow digits' : '';
      })),
    );
  }
  report('sudoku: a low window shows a large board beside its controls', low);
  const other = [];
  for (const [width, height, least, most] of STACKED) {
    other.push(
      ...(await check(page, [width, height], SUDOKU, (m) =>
        m.board < least - 1 || m.board > most + 1 ? 'board size' : '',
      )),
    );
  }
  for (const [width, height, board] of SIDEWAYS) {
    other.push(
      ...(await check(page, [width, height], SUDOKU, (m) =>
        near(m.board, board) && m.apart ? '' : 'board size',
      )),
    );
  }
  report('sudoku: the board grows on a big screen and keeps its size on phones', other);

  await page.goto(`${urlBase}/games/wordle`);
  await page.locator(WORD_GUESS[1]).first().waitFor();
  const words = [];
  for (const size of LOW_WINDOWS) {
    words.push(
      ...(await check(page, size, WORD_GUESS, (m) => {
        if (m.board < MIN_TILE) return 'small tiles';
        return m.fits ? '' : 'does not fit';
      })),
    );
  }
  for (const [width, height, , tile] of SIDEWAYS) {
    words.push(
      ...(await check(page, [width, height], WORD_GUESS, (m) =>
        near(m.board, tile) && m.fits ? '' : 'tile size',
      )),
    );
  }
  report('word guess: a low window shows large tiles and the whole keyboard', words);
  await context.close();
}
