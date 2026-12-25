// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotifyContext } from '../../hooks/notifyContextCore';
import type { AppUpdate } from '../../lib/appUpdate';
import { useAppUpdate } from './useAppUpdate';

const t = (key: string) => key;
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t, ready: true }),
}));

const page = vi.hoisted(() => ({
  update: null as AppUpdate | null,
  changed: () => {},
  room: null as { roomId: string; players: number } | null,
}));
vi.mock('../../lib/appUpdate', () => ({
  readyAppUpdate: () => page.update,
  onAppUpdate: (listener: () => void) => {
    page.changed = listener;
    return () => {};
  },
}));
vi.mock('../party/hooks/useOpenPartyRoom', () => ({
  watchOpenPartyRoom: (listener: (room: typeof page.room) => void) => {
    listener(page.room);
    return () => {};
  },
}));

let root: Root;
let go: NavigateFunction;
const notify = vi.fn();
const load = vi.fn();

const App = () => {
  const navigateTo = useNavigate();
  useEffect(() => {
    go = navigateTo;
  }, [navigateTo]);
  useAppUpdate();
  return null;
};
const open = (path: string) =>
  act(async () =>
    root.render(
      <NotifyContext value={notify}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </NotifyContext>,
    ),
  );
const deploy = () =>
  act(async () => {
    page.update = { load };
    page.changed();
  });
const navigate = (path: string) => act(async () => void go(path));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  page.update = null;
  page.room = null;
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('loads a new build on the hub without a word', async () => {
  await open('/');
  await deploy();
  expect(load).toHaveBeenCalledExactlyOnceWith();
  expect(notify).not.toHaveBeenCalled();
});

it('offers it once in a game and loads it back on the hub (#1456)', async () => {
  await open('/games/kniffel');
  await deploy();
  await navigate('/games/qwixx');
  expect(load).not.toHaveBeenCalled();
  expect(notify).toHaveBeenCalledOnce();
  await navigate('/');
  expect(load).toHaveBeenCalledExactlyOnceWith();
});

it('the button of the toast loads it at once', async () => {
  await open('/games/kniffel');
  await deploy();
  notify.mock.calls[0][2].onClick();
  expect(load).toHaveBeenCalledExactlyOnceWith(true);
});

it('waits for an open dialog on the hub', async () => {
  await open('/');
  const dialog = document.body.appendChild(document.createElement('dialog'));
  dialog.setAttribute('open', '');
  await deploy();
  await act(async () => vi.advanceTimersByTime(5_000));
  expect(load).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
  dialog.remove();
  await act(async () => vi.advanceTimersByTime(5_000));
  expect(load).toHaveBeenCalledOnce();
});

it('does not end a party room or a Melodiq session that runs behind the hub', async () => {
  page.room = { roomId: 'ABCD', players: 3 };
  await open('/');
  await deploy();
  expect(load).not.toHaveBeenCalled();
  expect(notify).toHaveBeenCalledOnce();

  page.room = null;
  await navigate('/games/melodiq');
  await navigate('/');
  expect(load).not.toHaveBeenCalled();
});

it.each([
  '/tv',
  '/games/melodiq/tv',
  '/games/tabletop?room=ABCD&gameId=standard-cards&role=screen',
])('says nothing on a TV (%s)', async (path) => {
  await open(path);
  await deploy();
  await act(async () => vi.advanceTimersByTime(5_000));
  expect(load).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
});
