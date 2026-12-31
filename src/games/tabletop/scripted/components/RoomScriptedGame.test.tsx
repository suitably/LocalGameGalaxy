// @vitest-environment happy-dom
/** What a card game of a party room says while the host's table is not here (#2453). */
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../../../context/HeaderLayoutContext';
import { localeT } from '../../../../lib/testing/localeT';
import { releaseRoomPeers, retainRoomPeer } from '../../../../modules/room-game';
import { RoomScriptedGame } from './RoomScriptedGame';
import { ScreenScriptedGame } from './ScreenScriptedGame';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const stable = vi.hoisted(() => ({
  t: (key: string) => key,
  i18n: { language: 'en' },
  navigate: vi.fn(),
  screen: { packet: null as object | null, synced: false },
}));
stable.t = localeT('en');
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => stable,
}));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useNavigate: () => stable.navigate,
}));
vi.mock(
  'mqtt',
  async () => (await import('../../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
vi.mock('../../../../modules/party/components/PartyDeviceNotice', () => ({
  PartyDeviceNotice: () => <i data-device-notice />,
}));
vi.mock('../../../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../hooks/useScreenSession', () => ({ useScreenSession: () => stable.screen }));
vi.mock('../hooks/useRoomSession', () => ({
  useRoomSession: () => ({
    room: { myId: 'me', isHost: false, players: [], members: [] },
    packet: null,
    dispatch: () => {},
    synced: false,
    seat: null,
    allowed: () => false,
    helped: {},
  }),
}));

const CONNECTING = 'Connecting to the party room…';
let root: Root;
let page: HTMLElement;
const show = (game: React.ReactNode) =>
  act(() =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <HeaderLayoutProvider>{game}</HeaderLayoutProvider>
      </ThemeProvider>,
    ),
  );
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const button = (name: string) =>
  [...page.querySelectorAll('button')].find((b) => b.textContent === name);

beforeEach(() => {
  vi.useFakeTimers();
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  releaseRoomPeers('ROOM');
  vi.useRealTimers();
});

it('says that it connects, and after a while what is missing and what to do', () => {
  show(<RoomScriptedGame scriptId="durak" roomId="ROOM" />);
  expect(page.textContent).toContain(CONNECTING);
  expect(page.querySelector('[role="status"]')?.getAttribute('aria-label')).toBe(CONNECTING);
  expect(button('Try again')).toBeUndefined();
  expect(page.querySelectorAll('[data-device-notice]')).toHaveLength(1);

  wait(13_000);
  expect(page.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(page.querySelectorAll('[data-device-notice]')).toHaveLength(1);
  expect(page.textContent).not.toContain(CONNECTING);
  act(() => button('Back to party room')!.click());
  expect(stable.navigate).toHaveBeenCalledWith('/party?room=ROOM');

  act(() => button('Try again')!.click());
  expect(page.textContent).toContain(CONNECTING);
});

it('offers a new host without the running game to start again, once and before the retry', () => {
  const peer = { stop: () => {}, waitingSince: Date.now(), startAgain: () => {} };
  retainRoomPeer('game', 'ROOM', () => peer);
  show(<RoomScriptedGame scriptId="durak" roomId="ROOM" />);
  wait(7_000);
  expect(page.textContent).toContain(CONNECTING);
  expect(page.querySelectorAll('[role="alert"]')).toHaveLength(1);
  wait(6_000);
  expect(page.querySelectorAll('[role="alert"]')).toHaveLength(2);
});

it('tells a TV whether it connects or waits for the host to deal, without buttons', () => {
  stable.screen = { packet: null, synced: false };
  show(<ScreenScriptedGame scriptId="durak" roomId="ROOM" />);
  expect(page.textContent).toBe(CONNECTING);
  stable.screen = { packet: { view: null, players: [] }, synced: true };
  show(<ScreenScriptedGame scriptId="durak" roomId="ROOM" />);
  expect(page.textContent).toBe('The host is about to start the game…');
  expect(page.querySelector('button')).toBeNull();
});
