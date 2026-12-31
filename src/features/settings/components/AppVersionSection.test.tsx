// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotifyContext } from '../../../hooks/notifyContextCore';
import type { AppUpdate } from '../../../lib/appUpdate';
import { AppVersionSection } from './AppVersionSection';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
const app = vi.hoisted(() => ({
  native: false,
  ready: null as AppUpdate | null,
  find: vi.fn<(onDownload: () => void) => Promise<AppUpdate | null>>(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => app.native } }));
vi.mock('../../../lib/appUpdate', () => ({
  findAppUpdate: app.find,
  readyAppUpdate: () => app.ready,
  onAppUpdate: () => () => {},
}));

const notify = vi.fn();
const load = vi.fn();
let root: Root;
const mount = () =>
  act(() =>
    root.render(
      <NotifyContext value={notify}>
        <AppVersionSection />
      </NotifyContext>,
    ),
  );
const button = () => document.querySelector('button');
const press = () => act(async () => button()?.click());

beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  app.native = false;
  app.ready = null;
  vi.clearAllMocks();
});

it('offers the new version and loads it on the next tap (#2500)', async () => {
  app.find.mockResolvedValue({ load });
  mount();
  await press();
  expect(load).not.toHaveBeenCalled();
  expect(button()?.textContent).toContain('common.reloadPage');
  await press();
  expect(app.find).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledOnce();
  expect(notify).not.toHaveBeenCalled();
});

it('says that this is the newest version, or that it could not look', async () => {
  mount();
  app.find.mockResolvedValueOnce(null);
  await press();
  expect(notify).toHaveBeenLastCalledWith('app_version.newest', 'success');
  app.find.mockRejectedValueOnce(new TypeError('offline'));
  await press();
  expect(notify).toHaveBeenLastCalledWith('app_version.failed', 'error');
  expect(button()?.disabled).toBe(false);
});

it('offers a version that is ready already without looking again', async () => {
  app.ready = { load };
  mount();
  expect(document.body.textContent).toContain('common.updateReady');
  await press();
  expect(app.find).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledOnce();
});

it('does not reload a page that was left during the download', async () => {
  let finish = (_found: AppUpdate) => {};
  app.find.mockImplementation((onDownload) => {
    onDownload();
    return new Promise((resolve) => (finish = resolve));
  });
  mount();
  await press();
  expect(button()?.textContent).toContain('app_version.downloading');
  expect(button()?.disabled).toBe(true);
  act(() => root.render(null));
  await act(async () => finish({ load }));
  expect(load).not.toHaveBeenCalled();
});

it('has no button in the Android app, which brings its build along', () => {
  app.native = true;
  mount();
  expect(document.body.textContent).toContain('app_version.installed');
  expect(button()).toBeNull();
});
