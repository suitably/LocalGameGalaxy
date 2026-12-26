// @vitest-environment happy-dom
/** The rules open from the header menu, on one device and in a party room (#2156), each with its own text (#2182). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MenuItem } from '../../context/headerLayoutContextCore';
import { WerewolfEntry } from './WerewolfEntry';

const header = vi.hoisted(() => ({
  items: [] as unknown[],
  setMenuItems: (items: unknown[]) => void (header.items = items),
}));
const invite = vi.hoisted(() => vi.fn());
vi.mock('../../context/headerLayoutContextCore', () => ({ useHeaderLayout: () => header }));
vi.mock('../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../modules/party', () => ({ useInvitePlayers: () => invite }));
vi.mock('./WerewolfRoomGame', () => ({
  WerewolfRoomGame: ({ roomId }: { roomId: string }) => `room ${roomId}`,
}));
vi.mock('react-i18next', async (original) => {
  const t = (key: string) => (key.endsWith('.help.rules') ? [`${key} 1`, `${key} 2`] : key);
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});

let root: Root;
const open = (url: string) => {
  window.history.replaceState(null, '', url);
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <WerewolfEntry />
      </ThemeProvider>,
    ),
  );
};
const items = () => header.items as MenuItem[];
const menu = (label: string) =>
  act(
    () =>
      void items()
        .find((i) => i.label === label)!
        .action(),
  );
const dialog = () => document.querySelector('[role="dialog"]')?.textContent;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('offers the invitation and the rules on one device', () => {
  open('/games/werewolf');
  expect(items().map((i) => i.label)).toEqual(['party.invite_players', 'common.a11y.info']);
  menu('party.invite_players');
  expect(invite).toHaveBeenCalledOnce();
  expect(dialog()).toBeUndefined();
  menu('common.a11y.info');
  expect(dialog()).toContain('games.werewolf.help.title');
  expect(dialog()).toContain('games.werewolf.help.rules 2');
});

it('offers the rules in a party room', () => {
  open('/games/werewolf?room=abcd');
  expect(document.body.textContent).toContain('room ABCD');
  expect(items().map((i) => i.label)).toEqual(['common.a11y.info']);
  menu('common.a11y.info');
  expect(dialog()).toContain('games.werewolf.room.help.title');
  expect(dialog()).toContain('games.werewolf.room.help.rules 2');
  // Those say that one device is passed around
  expect(dialog()).not.toContain('games.werewolf.help.rules');
});
