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
}));
vi.mock('../../lib/appUpdate', () => ({
  readyAppUpdate: () => page.update,
  onAppUpdate: (listener: () => void) => {
    page.changed = listener;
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
  page.update = null;
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

/** The options of the toast asked for as number `n`. */
const toast = (n: number) => notify.mock.calls[n][3];

it('asks on the hub until it is answered and does not reload by itself (#2500)', async () => {
  await open('/');
  await deploy();
  expect(notify).toHaveBeenCalledOnce();
  expect(toast(0).untilClosed).toBe(true);
  expect(toast(0).signal.aborted).toBe(false);
  toast(0).onClosed();
  await navigate('/games/kniffel');
  await navigate('/');
  expect(notify).toHaveBeenCalledOnce();
  expect(load).not.toHaveBeenCalled();
});

it('makes way for a game and asks again on the next return to the hub (#2500)', async () => {
  await open('/');
  await deploy();
  await navigate('/games/kniffel');
  expect(toast(0).signal.aborted).toBe(true);
  expect(notify).toHaveBeenCalledOnce();
  await navigate('/');
  expect(notify).toHaveBeenCalledTimes(2);
  expect(toast(1).untilClosed).toBe(true);
  expect(load).not.toHaveBeenCalled();
});

it('does not ask in a running game or a party room, but on the hub afterwards (#2500)', async () => {
  await open('/games/kniffel');
  await deploy();
  await navigate('/party');
  expect(notify).not.toHaveBeenCalled();
  await navigate('/');
  expect(notify).toHaveBeenCalledOnce();
});

it('asks once in the settings, for a moment, and once more on the hub', async () => {
  await open('/settings');
  await deploy();
  expect(toast(0).untilClosed).toBe(false);
  await navigate('/settings/games/kniffel');
  expect(toast(0).signal.aborted).toBe(false);
  toast(0).onClosed();
  await navigate('/');
  expect(toast(1).untilClosed).toBe(true);
  await navigate('/settings');
  expect(notify).toHaveBeenCalledTimes(2);
});

it('leaves the offer to the card on Settings → About (#2500)', async () => {
  await open('/settings/about');
  await deploy();
  expect(notify).not.toHaveBeenCalled();
  await navigate('/');
  expect(notify).toHaveBeenCalledOnce();
});

it('the button of the toast loads it', async () => {
  await open('/');
  await deploy();
  notify.mock.calls[0][2].onClick();
  expect(load).toHaveBeenCalledOnce();
});

it.each([
  '/tv',
  '/games/melodiq/tv',
  '/games/tabletop?room=ABCD&gameId=standard-cards&role=screen',
])('says nothing on a TV (%s)', async (path) => {
  await open(path);
  await deploy();
  expect(load).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
});
