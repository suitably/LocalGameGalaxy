// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  autoSeparationApi,
  type AutoSeparationStatus,
} from '../../../../../lib/companion/autoSeparationApi';
import { libraryShareApi } from '../../../../../lib/companion/libraryShareApi';
import { AutoSeparationSection } from '../AutoSeparationSection';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});
vi.mock('../../../../../lib/companion/autoSeparationApi', () => ({
  autoSeparationApi: {
    status: vi.fn(),
    backlog: vi.fn(),
    configure: vi.fn(),
    remove: vi.fn(),
    retry: vi.fn(),
  },
}));
vi.mock('../../../../../lib/companion/libraryShareApi', () => ({
  libraryShareApi: { hosts: vi.fn() },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const off: AutoSeparationStatus = {
  enabled: false,
  paused: false,
  hostId: null,
  blocked: null,
  waiting: 0,
  runningOn: null,
  items: [],
};
const on: AutoSeparationStatus = {
  ...off,
  enabled: true,
  waiting: 1,
  blocked: 'unreachable',
  items: [
    { songId: 'a', title: 'Halo', artist: 'B', state: 'waiting', error: null },
    { songId: 'b', title: 'Toxic', artist: 'C', state: 'failed', error: 'no' },
  ],
};
const host = { id: 'h1', name: 'Desk', url: 'http://d', createdAt: 1, lastUsedAt: 1 };

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.mocked(libraryShareApi.hosts).mockResolvedValue([host]);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = () => act(async () => root.render(<AutoSeparationSection reloadKey={false} />));
const click = async (label: string) => {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  expect(button, label).toBeDefined();
  await act(async () => button?.click());
};

it('turns on only after saying how many songs that is', async () => {
  vi.mocked(autoSeparationApi.status).mockResolvedValue(off);
  vi.mocked(autoSeparationApi.backlog).mockResolvedValue(12);
  vi.mocked(autoSeparationApi.configure).mockResolvedValue(on);
  await render();
  await act(async () => container.querySelector<HTMLInputElement>('input')?.click());
  expect(document.body.textContent).toContain('server.library_share.auto.enable_text');
  expect(autoSeparationApi.configure).not.toHaveBeenCalled();
  await click('server.library_share.auto.enable');
  expect(autoSeparationApi.configure).toHaveBeenCalledWith({ enabled: true });
  expect(container.textContent).toContain('B - Halo');
  expect(container.textContent).toContain('server.library_share.auto.blocked.unreachable');
});

it('pauses, removes and tries again', async () => {
  vi.mocked(autoSeparationApi.status).mockResolvedValue(on);
  for (const call of [autoSeparationApi.configure, autoSeparationApi.remove]) {
    vi.mocked(call).mockResolvedValue(on);
  }
  vi.mocked(autoSeparationApi.retry).mockResolvedValue(on);
  await render();
  await click('server.library_share.auto.pause');
  expect(autoSeparationApi.configure).toHaveBeenCalledWith({ paused: true });
  await click('server.library_share.auto.retry');
  expect(autoSeparationApi.retry).toHaveBeenCalledWith('b');
  await click('server.library_share.auto.remove');
  expect(autoSeparationApi.remove).toHaveBeenCalledWith('a');
});

it('shows nothing without a device and nothing set up', async () => {
  vi.mocked(libraryShareApi.hosts).mockResolvedValue([]);
  vi.mocked(autoSeparationApi.status).mockResolvedValue(off);
  await render();
  expect(container.textContent).toBe('');
});
