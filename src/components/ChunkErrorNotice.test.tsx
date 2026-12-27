// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

let root: Root;
let online = true;
const reload = vi.fn();
const Missing = () => {
  throw new TypeError('Failed to fetch dynamically imported module: /assets/Game.js');
};
const open = () =>
  act(async () =>
    root.render(
      <MemoryRouter>
        <ErrorBoundary>
          <Missing />
        </ErrorBoundary>
      </MemoryRouter>,
    ),
  );
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text);

beforeEach(() => {
  reload.mockClear();
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.spyOn(window.location, 'reload').mockImplementation(reload);
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

it('keeps the app while offline, and tries again once connected', async () => {
  online = false;
  await open();
  expect(reload).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain('common.offlineChunk');
  expect(document.querySelector('a')?.getAttribute('href')).toBe('/');
  expect(button('common.retry')?.disabled).toBe(true);

  online = true;
  await act(async () => void window.dispatchEvent(new Event('online')));
  await act(async () => button('common.retry')?.click());
  expect(reload).toHaveBeenCalledOnce();
});

it('reloads for a new version when connected', async () => {
  online = true;
  await open();
  expect(reload).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain('common.updateAvailable');
});
