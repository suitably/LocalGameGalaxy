// @vitest-environment happy-dom
/** The icon and the name of a role look the same in every view and every step of a turn (#2373). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { afterEach, expect, it, vi } from 'vitest';
import type { Player } from '../../logic/types';
import { NIGHT_ROLE_ORDER } from '../../logic/nightRoles';
import { StandardRoleNight } from '../night/StandardRoleNight';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const INK = '#123456';
const theme = createTheme({
  palette: { text: { primary: INK }, piece: { orange: '#ff8a3d' } } as object,
});

const player = (id: string, role: string, powerState: Player['powerState'] = {}): Player => ({
  id,
  name: id,
  role,
  isAlive: true,
  needsToAct: false,
  powerState,
});

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function show(role: string) {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() =>
    root.render(
      <ThemeProvider theme={theme}>
        <StandardRoleNight
          role={role}
          players={[
            player('actor', role, { hasHealPotion: true, hasKillPotion: true }),
            player('victim', 'VILLAGER', { isDeadSoon: true }),
          ]}
          customRoles={[]}
          round={1}
          nightActionLog={['victim']}
          onAction={() => {}}
          onSkip={() => {}}
        />
      </ThemeProvider>,
    ),
  );
}
const tap = (label: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!.click());
const iconColour = () => getComputedStyle(host.querySelector('svg')!.parentElement!).color;
const titleOf = (role: string) =>
  [...host.querySelectorAll('h1,h2,h3,h4,h5,h6')].find(
    (heading) => heading.textContent === `games.werewolf.roles.${role}`,
  );
const roleTitle = (role: string) => titleOf(role)?.className;
/** The room for the narrator buttons of `NightPhase`, which hang above the view. */
const roomAbove = (role: string) => getComputedStyle(titleOf(role)!.parentElement!).marginTop;

// The pack's screen is the narrator's dashboard, not the view of one role.
it.each(NIGHT_ROLE_ORDER.filter((role) => role !== 'WEREWOLF'))('%s: ink icon, h4', (role) => {
  show(role);
  expect(iconColour()).toBe(INK);
  expect(roleTitle(role)).toContain('MuiTypography-h4');
  expect(roomAbove(role)).toBe('32px');
});

it.each([
  ['WITCH', 'games.werewolf.ui.witch.use_kill'],
  ['WITCH', 'games.werewolf.ui.witch.use_heal'],
  ['PYROMANIAC', 'games.werewolf.ui.pyromaniac.oil_action'],
  ['THIEF', 'victim'],
])('%s keeps icon and title after "%s"', (role, button) => {
  show(role);
  const title = roleTitle(role);
  tap(button);
  expect(iconColour()).toBe(INK);
  expect(roleTitle(role)).toBe(title);
  expect(roomAbove(role)).toBe('32px');
});

it('SEER keeps the icon next to what was seen', () => {
  show('SEER');
  tap('victim');
  expect(iconColour()).toBe(INK);
});
