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
