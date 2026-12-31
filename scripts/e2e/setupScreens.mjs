/**
 * Smoke step: the start screens share one column (#2377). Going from game to game, the column keeps
 * its width, the distance below the header, the gaps and the corners of its cards; the settings use
 * the same page margin and card padding (DESIGN.md §4, §5), and the marks of their sliders stay
 * inside that padding (#2428). Runs in a browser because only it lays out the page.
 */
const SETUP = [
  '/games/whisperword',
  '/games/imposter',
  '/games/drawpot',
  '/games/guessart',
  '/games/werewolf',
  '/games/cards',
  '/games/storyteller',
  '/games/tunetrace',
  '/games/tabletop?gameId=skat&local=1',
];
/** Window, page margin, and padding of a card (DESIGN.md §4). */
const WINDOWS = [
  { width: 390, height: 844, margin: 16, column: 358, padding: 16 },
  { width: 1280, height: 800, margin: 24, column: 552, padding: 24 },
];
const GAP = 24;
const CORNER = 20;
const SETTINGS = ['/settings/general', '/settings/games/melodiq'];
/** Equal readings in a row, 50 ms apart, that count as final; and the longest wait in ms. */
const STEADY = 4;
const SETTLE = 5000;

/** Runs in the page: the parts of the setup column and the cards that lie in no other card. */
function measure() {
  const main = document.querySelector('main');
  const top = main.getBoundingClientRect().top;
  const seen = (el) => el.getClientRects().length > 0;
  const box = (el) => {
    const { left, top: y, width, bottom } = el.getBoundingClientRect();
    return { left, top: y - top, width, bottom: bottom - top };
  };
  const column = main.querySelector('[data-testid="setup-column"]');
  const cards = [...main.querySelectorAll('.MuiPaper-root')].filter(
    (el) => seen(el) && !el.parentElement.closest('.MuiPaper-root'),
  );
  // The settings: on a wide window the list of pages stands left of the cards.
  const areas = [...main.querySelectorAll('aside, section')].filter(seen).map(box);
  return {
    margin: Math.min(...areas.map((area) => area.left)),
    parts: column && [...column.children].filter(seen).map(box),
    cards: cards.map((el) => {
      const content = el.querySelector(':scope > .MuiCardContent-root') ?? el;
      return {
        ...box(el),
        corner: parseFloat(getComputedStyle(el).borderTopLeftRadius),
        padding: parseFloat(getComputedStyle(content).paddingLeft),
      };
    }),
    // Text below a slider that ends outside the slider, whose ends are the padding of the card.
    marksOutside: [...main.querySelectorAll('.MuiSlider-markLabel')].filter(seen).flatMap((el) => {
      const mark = el.getBoundingClientRect();
      const slider = el.closest('.MuiSlider-root').getBoundingClientRect();
      const over = Math.max(slider.left - mark.left, mark.right - slider.right);
      return over > 1 ? [`${el.textContent} by ${over.toFixed(1)} px`] : [];
    }),
  };
}

/** Reads the page until it stops changing: texts and lists arrive after the first paint. */
async function settled(page) {
  const end = Date.now() + SETTLE;
  let last = '';
  let size;
  for (let same = 0; same < STEADY && Date.now() < end;) {
    size = await page.evaluate(measure);
    const now = JSON.stringify(size);
    same = now === last && size.cards.length > 0 ? same + 1 : 0;
    last = now;
    await page.waitForTimeout(50);
  }
  return size;
}

const near = (value, wanted) => Math.abs(value - wanted) <= 1;

function cornerProblems(cards) {
  if (!cards.length) return ['no card'];
  const wrong = cards.filter((card) => !near(card.corner, CORNER));
  return wrong.length ? [`corners ${wrong.map((card) => card.corner)}`] : [];
}

function setupProblems({ parts, cards }, { margin, column }) {
  if (!parts?.length) return ['no setup column'];
  const wrong = cornerProblems(cards);
  if (!near(parts[0].top, margin)) wrong.push(`first part at ${parts[0].top}`);
  const widths = parts.filter((part) => !near(part.width, column)).map((part) => part.width);
  if (widths.length) wrong.push(`width ${widths}`);
  const gaps = parts.slice(1).map((part, i) => part.top - parts[i].bottom);
  // The start button sticks to the lower edge of the window and may cover what is above it.
  if (gaps.some((gap) => gap > 0 && !near(gap, GAP))) wrong.push(`gaps ${gaps}`);
  return wrong;
}

function settingsProblems({ cards, margin: found, marksOutside }, { margin, padding }) {
  const wrong = cornerProblems(cards);
  if (!near(found, margin)) wrong.push(`margin ${found}`);
  // A list or a folding section has its padding inside.
  const paddings = cards.map((card) => card.padding).filter((p) => p > 0 && !near(p, padding));
  if (paddings.length) wrong.push(`padding ${paddings}`);
  if (marksOutside.length) wrong.push(`slider marks outside: ${marksOutside.join(', ')}`);
  return wrong;
}

export async function checkSetupScreens(browser, urlBase, record) {
  const checks = [
    ...SETUP.map((path) => ['start screen', path, setupProblems]),
    ['start screen', '/games/tabletop', ({ cards }) => cornerProblems(cards)],
    ...SETTINGS.map((path) => ['settings', path, settingsProblems]),
  ];
  const found = checks.map(() => []);
  // Every window has its own page, so the two run at the same time.
  await Promise.all(
    WINDOWS.map(async (window) => {
      const { width, height } = window;
      const context = await browser.newContext({
        locale: 'en-US',
        viewport: { width, height },
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      for (const [i, [, path, problems]] of checks.entries()) {
        await page.goto(`${urlBase}${path}`);
        await page
          .locator('main .MuiPaper-root')
          .first()
          .waitFor({ timeout: SETTLE })
          .catch(() => {});
        const wrong = problems(await settled(page), window);
        if (wrong.length) found[i].push(`${width} px: ${wrong.join(', ')}`);
      }
      await context.close();
    }),
  );
  checks.forEach(([kind, path], i) =>
    record(`${kind} ${path}: shared measures`, !found[i].length, found[i].join('; ')),
  );
}
