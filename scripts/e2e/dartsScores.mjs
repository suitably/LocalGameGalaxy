/**
 * Smoke step: on a phone the scores of all darts players are above the number pad (#2277).
 * Runs in a browser because only it lays the page out.
 */
const WINDOWS = [
  { width: 360, height: 640 },
  { width: 390, height: 664 },
];
const NAMES = ['Anna', 'Ben', 'Carla', 'David'];
const ROUNDS = 8;

const single = (value) => ({ value, multiplier: 1, score: value });

/**
 * Count-up, the mode with the highest card: it also names the round. Nobody has equal totals,
 * except in a draw, where everyone has.
 */
function savedGame(turnCount, currentTurnThrows, draw = false) {
  const totals = NAMES.map(() => 0);
  const turns = Array.from({ length: turnCount }, (_, i) => {
    const player = i % NAMES.length;
    const last = draw ? 10 : 10 + player;
    const throws = [single(20), single(20), single(last)];
    const scoreBefore = totals[player];
    totals[player] += 40 + last;
    return { playerId: `p${player}`, throws, scoreBefore, scoreAfter: totals[player] };
  });
  const state = {
    settings: { mode: 'count_up', doubleOut: true },
    players: NAMES.map((name, i) => ({ id: `p${i}`, name })),
    turns,
    currentPlayerIndex: turnCount % NAMES.length,
    currentTurnThrows,
    winner: null,
  };
  return { state, totals };
}

const GAMES = {
  running: savedGame(NAMES.length * 2, [single(20), single(20)]),
  over: savedGame(NAMES.length * ROUNDS, []),
  draw: savedGame(NAMES.length * ROUNDS, [], true),
};

/** Texts not above the pad; one beside the window counts only when its row scrolls sideways. */
const hiddenTexts = (page, texts) =>
  page.evaluate((wanted) => {
    const pad = document.querySelector('[aria-label="Throw multiplier"]').getBoundingClientRect();
    const all = [...document.querySelectorAll('#main-content *')];
    const scrollsSideways = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const { overflowX } = getComputedStyle(p);
        if (overflowX === 'auto' && p.scrollWidth > p.clientWidth) {
          const { left, right } = p.firstElementChild.getBoundingClientRect();
          return left >= 0 && right <= innerWidth;
        }
      }
      return false;
    };
    return wanted.filter((text) => {
      const el = all.find((e) => !e.childElementCount && e.textContent.trim() === text);
      if (!el) return true;
      const { top, bottom, left, right } = el.getBoundingClientRect();
      const inWidth = left >= 0 && right <= innerWidth;
      return top < 0 || bottom > pad.top || !(inWidth || scrollsSideways(el));
    });
  }, texts);

export async function checkDartsScores(browser, urlBase, record) {
  const context = await browser.newContext({ locale: 'en-US', viewport: WINDOWS[0] });
  const page = await context.newPage();
  for (const [stage, { state, totals }] of Object.entries(GAMES)) {
    const texts = NAMES.flatMap((name, i) => {
      const inTurn = stage === 'running' && i === state.currentPlayerIndex;
      return [name, String(totals[i] + (inTurn ? 40 : 0))];
    });
    const hidden = [];
    for (const size of ['standard', 'xlarge']) {
      for (const viewport of WINDOWS) {
        await page.setViewportSize(viewport);
        // Stored from a page without the game, which saves its own state.
        await page.goto(`${urlBase}/settings`);
        await page.evaluate(
          ([game, textSize]) => {
            localStorage.setItem('darts_game_state', JSON.stringify(game));
            localStorage.setItem('lgg_text_size', textSize);
          },
          [state, size],
        );
        await page.goto(`${urlBase}/games/darts`);
        await page.getByRole('button', { name: 'Miss' }).waitFor();
        await page.evaluate(() => document.fonts.ready);
        const missing = await hiddenTexts(page, texts);
        if (process.env.SHOTS) {
          const file = `darts-${stage}-${size}-${viewport.width}.png`;
          await page.screenshot({ path: `${process.env.SHOTS}/${file}` });
        }
        if (missing.length) hidden.push(`${viewport.width}, ${size}: ${missing.join(' ')}`);
      }
    }
    record(
      `darts on a phone: every score above the pad, game ${stage}`,
      !hidden.length,
      hidden.join('; '),
    );
  }
  await context.close();
}
