// @vitest-environment happy-dom
/** The setup offers every role once, also one changed in the role editor (#2246). */
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { DEFAULT_ROLES } from '../../logic/defaultRoles';
import type { Role, RoleDefinition } from '../../logic/types';
import { RoleSelectionGrid } from './RoleSelectionGrid';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key.split('.').pop()! }),
}));

const builtIn = (id: string) => DEFAULT_ROLES.find((r) => r.id === id)!;
const swampWitch = { ...builtIn('WITCH'), name: 'Swamp Witch' };
const moonPriest: RoleDefinition = {
  ...builtIn('SEER'),
  id: 'moon',
  name: 'Moon Priest',
  isCustom: true,
};
/** The base werewolf has the stepper above the list instead of a checkbox. */
const OFFERED = DEFAULT_ROLES.filter((r) => r.id !== 'WEREWOLF').map((r) => r.id);

const show = mountForTests();
const toggled = vi.fn<(role: Role) => void>();
const labels = () => [...document.querySelectorAll('label')];
const names = () => labels().map((label) => label.querySelector('p')!.textContent);

const open = (customRoles: RoleDefinition[]) =>
  show(
    <RoleSelectionGrid
      customRoles={customRoles}
      enabledRoles={[]}
      onToggle={toggled}
      onShowInfo={() => {}}
    />,
  );

it('lists a changed built-in role once, in its place and with its new name', async () => {
  await open([swampWitch]);
  expect(names()).toEqual(OFFERED.map((id) => (id === 'WITCH' ? 'Swamp Witch' : id)));
  await act(async () =>
    labels()
      .find((label) => label.textContent!.includes('Swamp Witch'))!
      .querySelector('input')!
      .click(),
  );
  expect(toggled.mock.calls).toEqual([['WITCH']]);
});

it('offers no checkbox for a changed base werewolf: the stepper sets its number', async () => {
  await open([{ ...builtIn('WEREWOLF'), name: 'Swamp Wolf' }]);
  expect(names()).toEqual(OFFERED);
});

it('lists custom roles after the built-in ones', async () => {
  await open([moonPriest, swampWitch]);
  expect(names()).toHaveLength(OFFERED.length + 1);
  expect(names().at(-1)).toBe('Moon Priest');
});
