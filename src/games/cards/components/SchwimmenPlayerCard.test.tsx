// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastOf, renderInMode } from '../../../lib/testing/lightContrast';
import type { CardPlayer } from '../logic/types';
import { SchwimmenPlayerCard } from './SchwimmenPlayerCard';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const nothing = () => {};
let cleanUp = nothing;
afterEach(() => cleanUp());

const player: CardPlayer = {
  id: 'p1',
  name: 'Ada',
  lives: 0,
  isSwimming: false,
  isEliminated: true,
  score: 0,
  roundScores: [],
  bids: [],
  tricksWon: [],
};

describe('SchwimmenPlayerCard of a player who is out (#2370)', () => {
  it.each(['light', 'dark'] as const)('name and "Eliminated" are readable: %s', (mode) => {
    cleanUp = renderInMode(
      mode,
      <SchwimmenPlayerCard
        player={player}
        isMarkedLoser={false}
        actionsEnabled
        onToggleLoser={nothing}
        onBlitz={nothing}
        onAdjustLife={nothing}
      />,
    );
    const name = document.querySelector('.MuiTypography-subtitle1')!;
    const chip = document.querySelector('.MuiChip-label')!;
    expect(name.textContent).toBe('Ada');
    expect(contrastOf(name)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOf(chip)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Buttons of a player in the round (#2374)', () => {
  const filledButtons = (isMarkedLoser: boolean) => {
    cleanUp = renderInMode(
      'light',
      <SchwimmenPlayerCard
        player={{ ...player, lives: 3, isEliminated: false }}
        isMarkedLoser={isMarkedLoser}
        actionsEnabled
        onToggleLoser={nothing}
        onBlitz={nothing}
        onAdjustLife={nothing}
      />,
    );
    return [...document.querySelectorAll('.MuiButton-contained')].map((b) => b.textContent);
  };

  it('none is filled before somebody is marked: only "Complete round" is the primary button', () => {
    expect(filledButtons(false)).toEqual([]);
  });

  it('the filled one is the mark, never "Feuer!"', () => {
    expect(filledButtons(true)).toEqual(['games.cards.schwimmen.marked_loser']);
  });

  it('"Feuer!" has the fill and the text weight of "-1 life"', () => {
    filledButtons(false);
    const [life, feuer] = [...document.querySelectorAll('.MuiButton-root')].map((b) => {
      const { backgroundColor, fontWeight } = getComputedStyle(b);
      return { backgroundColor, fontWeight };
    });
    expect(feuer).toEqual(life);
  });
});
