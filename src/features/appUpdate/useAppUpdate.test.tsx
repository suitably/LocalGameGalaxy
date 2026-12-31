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

it('asks on the hub until it is answered and does not reload by itself (#2500)', async () => {
  await open('/');
  await deploy();
  await navigate('/games/kniffel');
  await navigate('/');
  expect(load).not.toHaveBeenCalled();
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.calls[0][3]).toEqual({ untilClosed: true });
});

it('asks once in a game, for a moment, and once more back on the hub (#1456)', async () => {
  await open('/games/kniffel');
  await deploy();
  await navigate('/games/qwixx');
  expect(notify).toHaveBeenCalledOnce();
  expect(notify.mock.calls[0][3]).toEqual({ untilClosed: false });
  await navigate('/');
  await navigate('/games/qwixx');
  await navigate('/');
  expect(notify).toHaveBeenCalledTimes(2);
  expect(notify.mock.calls[1][3]).toEqual({ untilClosed: true });
  expect(load).not.toHaveBeenCalled();
});

it('the button of the toast loads it', async () => {
  await open('/games/kniffel');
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
