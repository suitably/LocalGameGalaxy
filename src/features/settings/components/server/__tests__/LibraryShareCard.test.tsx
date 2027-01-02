// @vitest-environment happy-dom
/**
 * #1513: the card shows the shares of the connected server, not of the one before.
 * #2528: a list that could not be read is an error to retry, never an empty library.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notifyServerConnectionChanged } from '../../../../../lib/companion/companionSettingsEvents';
import {
  libraryShareApi,
  type PullManifestItem,
  type PullStatus,
} from '../../../../../lib/companion/libraryShareApi';
import { CompanionRequestError } from '../../../../../lib/companion/companionRequest';
import { typeInto } from '../../../../../lib/testing/typeInto';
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
    lyricsOffers: vi.fn(() => new Promise(() => {})),
    stemOffers: vi.fn().mockRejectedValue(new Error('HTTP 404')),
    connect: vi.fn(),
    disconnect: vi.fn(),
    hosts: vi.fn().mockResolvedValue([]),
    discovery: vi.fn(() => Promise.reject(new Error('HTTP 404'))),
  },
}));
vi.mock('../../../../../lib/companion/autoSeparationApi', () => ({
  autoSeparationApi: { status: vi.fn(() => Promise.reject(new Error('HTTP 404'))) },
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

const button = (label: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === label);
const EMPTY = 'server.library_share.empty';
const RETRY = 'common.retry';

it('offers to retry a list that could not be read instead of calling the library empty', async () => {
  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull(OLD_SOURCE));
  vi.mocked(libraryShareApi.manifest).mockRejectedValueOnce(new Error('The list broke.'));
  await act(async () => root.render(<LibraryShareCard />));
  expect(container.textContent?.split('The list broke.')).toHaveLength(2); // said once
  expect(container.textContent).not.toContain(EMPTY);

  await act(async () => button(RETRY)?.click());
  expect(container.textContent).toContain('Old song');
  expect(container.textContent).not.toContain('The list broke.');
  expect(button(RETRY)).toBeUndefined();
});

it('asks for a new code when the share has ended before the retry', async () => {
  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull(OLD_SOURCE));
  vi.mocked(libraryShareApi.manifest).mockRejectedValueOnce(new Error('The list broke.'));
  await act(async () => root.render(<LibraryShareCard />));

  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull());
  await act(async () => button(RETRY)?.click());
  expect(container.textContent).toContain('server.library_share.take_desc');
  expect(container.textContent).not.toContain('The list broke.');
});

it('asks for a new code when the retry learns that the other server ended the share', async () => {
  const ended = new CompanionRequestError(400, 'It has ended.', undefined, 'share_refused');
  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull(OLD_SOURCE));
  vi.mocked(libraryShareApi.manifest).mockRejectedValueOnce(ended).mockRejectedValueOnce(ended);
  vi.mocked(libraryShareApi.disconnect).mockResolvedValue(pull());
  await act(async () => root.render(<LibraryShareCard />));
  expect(container.textContent).not.toContain('server.library_share.take_desc');

  await act(async () => button(RETRY)?.click());
  expect(container.textContent).toContain('server.library_share.take_desc');
  expect(container.textContent).toContain('It has ended.');
});

it('does not call the library empty before the list has arrived', async () => {
  let answer = (_: PullManifestItem[]) => {};
  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull(OLD_SOURCE));
  vi.mocked(libraryShareApi.manifest).mockReturnValueOnce(
    new Promise((resolve) => (answer = resolve)),
  );
  await act(async () => root.render(<LibraryShareCard />));
  expect(container.textContent).not.toContain(EMPTY);
  await act(async () => answer([]));
  expect(container.textContent).toContain(EMPTY);
});

it('keeps the list when reading it again after a copy fails', async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(libraryShareApi.pullStatus).mockResolvedValueOnce({
      ...pull(OLD_SOURCE),
      running: true,
    });
    await act(async () => root.render(<LibraryShareCard />));
    vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull(OLD_SOURCE));
    vi.mocked(libraryShareApi.manifest).mockRejectedValueOnce(new Error('The list broke.'));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(container.textContent).toContain('The list broke.');
    expect(container.textContent).toContain('Old song');
    expect(button(RETRY)).toBeDefined();
  } finally {
    vi.useRealTimers();
  }
});

it('ignores the failed list of a share left for another one', async () => {
  let failLate = (_: Error) => {};
  vi.mocked(libraryShareApi.pullStatus).mockResolvedValue(pull(OLD_SOURCE));
  vi.mocked(libraryShareApi.manifest).mockReturnValueOnce(
    new Promise((_, reject) => (failLate = reject)),
  );
  await act(async () => root.render(<LibraryShareCard />));
  vi.mocked(libraryShareApi.disconnect).mockResolvedValue(pull());
  await act(async () => button('server.library_share.disconnect')?.click());

  vi.mocked(libraryShareApi.connect).mockResolvedValue(pull('http://192.168.1.30:3000'));
  const [address, code] = container.querySelectorAll('input');
  await typeInto(address, '192.168.1.30:3000');
  await typeInto(code, 'abc');
  const form = container.querySelector('form');
  await act(async () => {
    form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => failLate(new Error('The list broke.')));
  expect(container.textContent).toContain('Old song');
  expect(container.textContent).not.toContain('The list broke.');
});
