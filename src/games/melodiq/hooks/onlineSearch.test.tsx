// @vitest-environment happy-dom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { melodiqFetch } from '../api/melodiqFetch';
import { MelodiqHomeView } from '../components/MelodiqHomeView';
import { useSearchFilters } from './useSearchFilters';

vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./useSongsCore', () => ({ useSongs: () => ({ localLibrary: {} }) }));
// Virtuoso draws no rows without a layout
vi.mock('../components/SongBrowseList', () => ({
  SongBrowseList: (props: { totalCount: number; renderRow: (i: number) => React.ReactNode }) =>
    Array.from({ length: props.totalCount }, (_, i) => <p key={i}>{props.renderRow(i)}</p>),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

interface Request {
  words: string | null;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}
const requests: Request[] = [];
const unused = () => {};
let search: ReturnType<typeof useSearchFilters>;
let navigate: NavigateFunction;
let cleanup = unused;
let container: HTMLElement;

function Home({ hasConnectionError }: { hasConnectionError: boolean }) {
  const state = useSearchFilters([]);
  const go = useNavigate();
  useEffect(() => {
    search = state;
    navigate = go;
  });
  return (
    <MelodiqHomeView
      visible
      searchFilterState={state}
      songs={[]}
      jobs={[]}
      isLoading={false}
      hasConnectionError={hasConnectionError}
      refreshSongs={async () => undefined}
      isClient
      isGuest={false}
      canDownload
      viewMode="list"
      handleSelectSong={unused}
      handleSongLongPress={unused}
      handleDownloadAndQueue={unused}
      handleDownloadOnly={unused}
      onOpenPlaylist={unused}
    />
  );
}

let render: (hasConnectionError?: boolean) => Promise<void>;
const text = () => container.textContent;
const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
/** Types the words and waits until they are asked for. */
const searchFor = async (words: string) => {
  await act(async () => search.setSearchQuery(words));
  await pass(1000);
};
const found = (title: string) => ({ songs: [{ usdbId: 1, title, artist: 'Someone' }] });
const answer = (index: number, title: string) =>
  act(async () => requests[index].resolve(found(title)));
const fail = (index: number, error: Error) => act(async () => requests[index].reject(error));
const usdbDown = () => new CompanionRequestError(502, 'USDB is not reachable');
const retryButton = () =>
  [...container.querySelectorAll('button')].find(
    (b) => b.textContent === 'melodiq.song_load_retry',
  );

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(unused);
  requests.length = 0;
  vi.mocked(melodiqFetch).mockImplementation(
    (path) =>
      new Promise<never>((resolve, reject) => {
        const words = new URL(path, 'http://x').searchParams.get('q');
        requests.push({ words, resolve: resolve as Request['resolve'], reject });
      }),
  );
  container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  render = (hasConnectionError = false) =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <Home hasConnectionError={hasConnectionError} />
        </MemoryRouter>,
      ),
    );
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  await render();
  await act(async () => search.setIsOnlineSearch(true));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the online search (#2265)', () => {
  it('shows what it found', async () => {
    await searchFor('queen');
    await answer(0, 'Bohemian Rhapsody');
    expect(text()).toContain('Bohemian Rhapsody');
    expect(text()).not.toContain('no_results');
  });

  it('says why it failed, and searches again on request', async () => {
    await searchFor('queen');
    await fail(0, usdbDown());
    expect(text()).toContain('server.error.failed (USDB is not reachable)');

    await act(async () => retryButton()?.click());
    expect(text()).not.toContain('server.error');
    await pass(1000);
    expect(requests.map((r) => r.words)).toEqual(['queen', 'queen']);
    await answer(1, 'Bohemian Rhapsody');
    expect(text()).toContain('Bohemian Rhapsody');
  });

  it('does not show the songs of the search before', async () => {
    await searchFor('queen');
    await answer(0, 'Bohemian Rhapsody');
    await act(async () => search.setSearchQuery('abba'));
    expect(text()).not.toContain('Bohemian Rhapsody');
    await pass(1000);
    await fail(1, usdbDown());
    expect(text()).not.toContain('Bohemian Rhapsody');
    expect(text()).toContain('server.error.failed');
  });

  it('ignores an answer or a failure for earlier words', async () => {
    await searchFor('queen');
    await searchFor('que');
    await searchFor('abba');
    await answer(2, 'Waterloo');
    await answer(0, 'Bohemian Rhapsody');
    await fail(1, usdbDown());
    expect(text()).toContain('Waterloo');
    expect(text()).not.toContain('Bohemian Rhapsody');
    expect(text()).not.toContain('server.error');
  });

  it('is still searching when only earlier words were answered', async () => {
    await searchFor('queen');
    await searchFor('abba');
    await answer(0, 'Bohemian Rhapsody');
    expect(text()).not.toContain('Bohemian Rhapsody');
    expect(text()).not.toContain('no_results');
  });

  it('says that nothing was found only after an answer', async () => {
    expect(text()).not.toContain('no_results');
    await act(async () => search.setSearchQuery('xyz'));
    expect(text()).not.toContain('no_results');
    await pass(1000);
    expect(text()).not.toContain('no_results');
    await act(async () => requests[0].resolve({ songs: [] }));
    expect(text()).toContain('melodiq.library.no_results');
  });

  it('goes on while the address changes', async () => {
    await searchFor('queen');
    await act(async () => navigate('?view=x'));
    await answer(0, 'Bohemian Rhapsody');
    await pass(1000);
    expect(text()).toContain('Bohemian Rhapsody');
    expect(requests).toHaveLength(1);
  });

  it('asks with a time limit', async () => {
    await searchFor('queen');
    expect(vi.mocked(melodiqFetch).mock.calls[0][1]?.timeoutMs).toBeGreaterThan(0);
  });

  it('leaves the message to the library when that cannot reach the server either', async () => {
    await searchFor('queen');
    await fail(0, new TypeError('Failed to fetch'));
    expect(text()).toContain('server.error.offline');
    await render(true);
    expect(text()).toContain('melodiq.client_connection_error');
    expect(text()).not.toContain('server.error.offline');
  });
});
