// @vitest-environment happy-dom
/** #1513: the card shows the shares of the connected server, not of the one before. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notifyServerConnectionChanged } from '../../../../../lib/companion/companionSettingsEvents';
import { libraryShareApi, type PullStatus } from '../../../../../lib/companion/libraryShareApi';
import { LibraryShareCard } from '../LibraryShareCard';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});
vi.mock('../../../../../lib/companion/libraryShareApi', () => ({
  libraryShareApi: {
    shareStatus: vi.fn(),
    pullStatus: vi.fn(),
    manifest: vi.fn(),
    stemOffers: vi.fn().mockRejectedValue(new Error('HTTP 404')),
    hosts: vi.fn().mockResolvedValue([]),
  },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const OLD_SOURCE = 'http://192.168.1.20:3000';
const pull = (url?: string): PullStatus => ({
  connected: url !== undefined,
  source: url === undefined ? null : { url, expiresAt: Date.now() + 60_000 },
  running: false,
  items: [],
});
let container: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.mocked(libraryShareApi.shareStatus).mockRejectedValue(new Error('HTTP 404'));
  vi.mocked(libraryShareApi.manifest).mockResolvedValue([
    {
      kind: 'song',
      id: '1',
      title: 'Old song',
      creator: null,
      folder: 'Old song',
      files: 1,
      bytes: 1,
      folderExists: false,
    },
  ]);
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

it('drops the list of the previous server when another one is connected', async () => {
  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull(OLD_SOURCE));
  await act(async () => root.render(<LibraryShareCard />));
  expect(container.textContent).toContain('Old song');

  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull());
  await act(async () => notifyServerConnectionChanged());
  expect(container.textContent).toContain('server.library_share.title');
  expect(container.textContent).not.toContain('Old song');
});

it('ignores an answer of the previous server that comes late', async () => {
  let answerLate = (_: PullStatus) => {};
  vi.mocked(libraryShareApi.pullStatus).mockReturnValueOnce(
    new Promise((resolve) => (answerLate = resolve)),
  );
  await act(async () => root.render(<LibraryShareCard />));

  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull());
  await act(async () => notifyServerConnectionChanged());
  await act(async () => answerLate(pull(OLD_SOURCE)));
  expect(container.textContent).toContain('server.library_share.title');
  expect(container.textContent).not.toContain('Old song');
});
