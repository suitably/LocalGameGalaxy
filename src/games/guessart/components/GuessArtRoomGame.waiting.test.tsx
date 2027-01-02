// @vitest-environment happy-dom
/** What GuessArt of a party room says before the game is here (#2675). */
import { act } from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../../context/HeaderLayoutContext';
import { localeT } from '../../../lib/testing/localeT';
import { initialGuessArtRoom } from '../logic/guessartRoom';
import { GuessArtRoomGame } from './GuessArtRoomGame';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const stable = vi.hoisted(() => ({
  t: (key: string) => key,
  i18n: { language: 'en' },
  navigate: vi.fn(),
  live: {} as Record<string, unknown>,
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
  async () => (await import('../../../modules/sync/testing/fakeMqttBroker')).fakeMqttModule,
);
vi.mock('../../../modules/party/components/PartyDeviceNotice', () => ({
  PartyDeviceNotice: () => <i data-device-notice />,
}));
vi.mock('../../../context/titleContextCore', () => ({ usePageTitle: () => {} }));
vi.mock('../../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../hooks/useGuessArtRoom', () => ({ useGuessArtRoom: () => stable.live }));

let root: Root;
let page: HTMLElement;
function show(live: { synced: boolean; isHost: boolean }) {
  stable.live = { ...live, myId: 'me', state: initialGuessArtRoom('host') };
  act(() =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <HeaderLayoutProvider>
          <GuessArtRoomGame roomId="ROOM" language="en" />
        </HeaderLayoutProvider>
      </ThemeProvider>,
    ),
  );
}
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const buttons = () => [...page.querySelectorAll('button')].map((b) => b.textContent);

beforeEach(() => {
  vi.useFakeTimers();
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.useRealTimers();
});

it('explains to a guest after a while why the game does not come, with two ways on', () => {
  show({ synced: false, isHost: false });
  expect(page.textContent).toContain('Connecting to the room…');
  expect(buttons()).not.toContain('Try again');
  expect(page.querySelectorAll('[data-device-notice]')).toHaveLength(1);
  wait(13_000);
  expect(page.querySelectorAll('[role="alert"]')).toHaveLength(1);
  expect(buttons()).toEqual(expect.arrayContaining(['Try again', 'Back to party room']));
});

it.each([true, false])('says that a second player is missing (host: %s)', (isHost) => {
  show({ synced: true, isHost });
  wait(13_000);
  expect(page.textContent).toContain('At least 2 players are required');
  expect(buttons()).not.toContain('Back to party room');
});
