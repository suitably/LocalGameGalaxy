// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastOf, renderInMode } from '../../../lib/testing/lightContrast';
import { ModifierRouletteBar } from './ModifierRouletteBar';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

let cleanUp = () => {};
afterEach(() => cleanUp());

describe.each(['light', 'dark'] as const)('word roulette in %s mode (#2396)', (mode) => {
  it.each([false, true])('dice and count are readable, all words matched: %s', (matched) => {
    cleanUp = renderInMode(
      mode,
      <ModifierRouletteBar
        evaluation={[
          { word: 'moon', matched: true },
          { word: 'boat', matched },
        ]}
      />,
    );
    const count = [...document.querySelectorAll('.MuiTypography-caption')].find((el) =>
      el.textContent?.includes('storyteller.wordsMatched'),
    )!;
    expect(contrastOf(count)).toBeGreaterThanOrEqual(4.5);
    const dice = document.querySelector('[data-testid="CasinoRoundedIcon"]')!;
    expect(contrastOf(dice)).toBeGreaterThanOrEqual(3);
    const tick = document.querySelector('[data-testid="CheckCircleRoundedIcon"]')!;
    expect(contrastOf(tick)).toBeGreaterThanOrEqual(3);
  });
});
