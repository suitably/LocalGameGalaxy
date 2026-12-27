import { expect, it } from 'vitest';
import { fitWerewolves, maxWerewolves, packCanMatchOthers } from './setupRules';
import type { Player } from './types';
import { getWinningFaction } from './utils';

const deal = (wolves: number, total: number): Player[] =>
  Array.from({ length: total }, (_, i) => ({
    id: `${i}`,
    name: `${i}`,
    role: i < wolves ? 'WEREWOLF' : 'VILLAGER',
    isAlive: true,
    needsToAct: false,
    powerState: {},
  }));

it('allows exactly the werewolves that do not win at once (#1633)', () => {
  for (let total = 4; total <= 30; total++) {
    const max = maxWerewolves(total);
    expect(getWinningFaction(deal(max, total), [])).toBeNull();
    expect(getWinningFaction(deal(max + 1, total), [])).toBe('WEREWOLVES');
    expect(packCanMatchOthers(max, false, total)).toBe(false);
    expect(packCanMatchOthers(max + 1, false, total)).toBe(true);
  }
});

it('leaves the stored number alone while players are missing', () => {
  expect(fitWerewolves(3, 0)).toBe(3);
  expect(fitWerewolves(3, 4)).toBe(1);
  expect(fitWerewolves(0, 6)).toBe(1);
});
