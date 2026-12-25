/** A role shows the icon of its card again when it is called at night (#1698, DESIGN.md §7). */
import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Player } from '../../logic/types';
import { NIGHT_ROLE_ORDER } from '../../logic/nightRoles';
import { StandardRoleNight } from '../night/StandardRoleNight';
import { RoleIcon } from '../RoleIcon';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const player = (id: string, role: string): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState: {},
});

const iconsOf = (html: string) => [...html.matchAll(/data-testid="(\w+)"/g)].map((m) => m[1]);

// The pack's screen is the narrator's dashboard, not the view of one role.
it.each(NIGHT_ROLE_ORDER.filter((role) => role !== 'WEREWOLF'))('%s', (role) => {
  const html = renderToStaticMarkup(
    <StandardRoleNight
      role={role}
      players={[player('actor', role), player('victim', 'VILLAGER')]}
      customRoles={[]}
      round={1}
      nightActionLog={['victim']}
      onAction={() => {}}
      onSkip={() => {}}
    />,
  );
  expect(iconsOf(html)).toEqual(iconsOf(renderToStaticMarkup(<RoleIcon icon={role} />)));
});
