// @vitest-environment happy-dom
/** Nothing is fetched until the user asks, and another recording only after a question. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { libraryShareApi, type StemOffer } from '../../../../../lib/companion/libraryShareApi';
import { LibraryStemOffers } from '../LibraryStemOffers';
import type { LibraryPullState } from '../useLibraryPull';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});
vi.mock('../../../../../lib/companion/libraryShareApi', () => ({
  libraryShareApi: { stemOffers: vi.fn() },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const offer = (id: string, recording: StemOffer['recording']): StemOffer => ({
  id,
  title: id,
  artist: '',
  recording,
  bytes: 1,
});
const pull = { status: { running: false, items: [] }, busy: false } as unknown as LibraryPullState;
let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const click = (text: string) =>
  act(async () => {
    [...document.querySelectorAll('button')]
      .filter((b) => b.textContent === text)
      .at(-1)
      ?.click();
  });

const render = async (offers: StemOffer[]) => {
  vi.mocked(libraryShareApi.stemOffers).mockResolvedValue({
    checking: false,
    total: offers.length,
    checked: offers.length,
    failed: 0,
    offers,
  });
  const onStart = vi.fn();
  await act(async () => root.render(<LibraryStemOffers pull={pull} onStart={onStart} />));
  return onStart;
};

it('shows nothing without offers', async () => {
  await render([]);
  expect(container.textContent).toBe('');
});

it('fetches all with the same recording at once', async () => {
  const onStart = await render([offer('a', 'same'), offer('b', 'same'), offer('c', 'different')]);
  expect(onStart).not.toHaveBeenCalled();
  await click('server.library_share.stems.add_all');
  expect(onStart).toHaveBeenCalledWith([
    { kind: 'song', id: 'a', stems: 'add' },
    { kind: 'song', id: 'b', stems: 'add' },
  ]);
});

it('asks before it takes their version', async () => {
  const onStart = await render([offer('c', 'different')]);
  await click('server.library_share.stems.take');
  expect(onStart).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain('server.library_share.stems.take_text');
  await click('server.library_share.stems.take');
  expect(onStart).toHaveBeenCalledWith([{ kind: 'song', id: 'c', stems: 'replace' }]);
});
