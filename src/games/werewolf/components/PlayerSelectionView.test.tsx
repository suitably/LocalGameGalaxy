// @vitest-environment happy-dom
/** The question stands apart from the names, further than two rows of names from each other (#2371). */
import { expect, it } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { Player } from '../logic/types';
import { PlayerSelectionView } from './PlayerSelectionView';

const show = mountForTests();
const vera: Player = {
  id: 'vera',
  name: 'Vera',
  role: 'VILLAGER',
  isAlive: true,
  needsToAct: false,
  powerState: {},
};

it.each([
  ['without', undefined],
  ['with', <p key="extra">Extra</p>],
])('keeps a gap above the names %s extra content', async (_, extraContent) => {
  await show(
    <PlayerSelectionView
      icon={null}
      title="Witch"
      instruction="Whom?"
      players={[vera]}
      onSelect={() => {}}
      buttonColor="error"
      extraContent={extraContent}
    />,
  );
  const name = document.querySelector('button')!;
  const names = getComputedStyle(name.parentElement!);
  const betweenRows =
    parseFloat(names.rowGap || names.gap) + parseFloat(getComputedStyle(name).marginBottom);
  expect(betweenRows).toBe(16);
  expect(parseFloat(names.marginTop)).toBeGreaterThan(betweenRows);
});
