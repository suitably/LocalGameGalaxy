// @vitest-environment happy-dom
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let language = 'en';
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => `${language} ${key}`, ready: true }),
}));

let tvDevice = false;
vi.mock('../../lib/tvDevice', () => ({ isTvDevice: async () => tvDevice }));

let root: Root;
const notify = vi.fn();

/** A fresh session: the app shell's hook and the storage it listens to. */
async function openApp(beforeRender?: (write: () => void) => void, onScreen = false) {
  vi.resetModules();
  const { storage } = await import('../../lib/storage');
  const { NotifyContext } = await import('../../hooks/notifyContextCore');
  const { useStorageWarning } = await import('./useStorageWarning');
  const App = () => {
    useStorageWarning(onScreen);
    return null;
  };
  const write = () => void storage.set('k', 'v');
  beforeRender?.(write);
  const render = () =>
    act(async () =>
      root.render(
        <StrictMode>
          <NotifyContext.Provider value={notify}>
            <App />
          </NotifyContext.Provider>
        </StrictMode>,
      ),
    );
  await render();
  return { write: () => act(async () => write()), render };
}

const failWrites = () =>
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
  });

beforeEach(() => {
  language = 'en';
  tvDevice = false;
  notify.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('stays silent while writes succeed', async () => {
  const app = await openApp();
  await app.write();
  expect(notify).not.toHaveBeenCalled();
});

it('warns once, however many writes fail and when the language changes', async () => {
  const app = await openApp();
  failWrites();
  await app.write();
  await app.write();
  language = 'de';
  await app.render();
  expect(notify.mock.calls).toEqual([
    ['en common.storageWriteFailed', 'warning', undefined, { untilClosed: true }],
  ]);
});

it('warns about a write that failed before the first render', async () => {
  failWrites();
  await openApp((write) => write());
  expect(notify).toHaveBeenCalledTimes(1);
});

it('goes away by itself on a big screen, where nobody can close it', async () => {
  failWrites();
  await openApp((write) => write(), true);
  expect(notify.mock.calls[0][3]).toEqual({ untilClosed: false });
});

it('goes away by itself in the TV app, which starts on the hub before its screen page', async () => {
  tvDevice = true;
  failWrites();
  await openApp((write) => write());
  expect(notify.mock.calls[0][3]).toEqual({ untilClosed: false });
});
